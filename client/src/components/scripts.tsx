import { useState, useMemo, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Search, ArrowUpDown, ChevronLeft, ChevronRight, Plus, Edit, Trash2, Eye, Copy, Play, Star, Code, FileText, Calendar, User, Tag, Globe, Lock } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogTrigger, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Checkbox } from "@/components/ui/checkbox";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Script, insertScriptSchema, SCRIPT_CATEGORIES, SUPPORTED_LANGUAGES } from "@shared/schema";
import { formatDateTimeTZ } from "@/lib/time";
import { useToast } from "@/hooks/use-toast";
import { useSocket } from "@/hooks/use-socket";
import { apiRequest, queryClient } from "@/lib/queryClient";

type SortField = 'name' | 'language' | 'category' | 'createdAt' | 'updatedAt' | 'executionCount';
type SortDirection = "asc" | "desc";

// Form schema for creating/editing scripts
const scriptFormSchema = insertScriptSchema.extend({
  tags: z.array(z.string()).optional(),
});

type ScriptFormData = z.infer<typeof scriptFormSchema>;

interface ScriptsProps {
  showOnlyUserScripts?: boolean;
  showTemplatesOnly?: boolean;
  compactView?: boolean;
}

export function Scripts({ 
  showOnlyUserScripts = true, 
  showTemplatesOnly = false,
  compactView = false 
}: ScriptsProps) {
  const { toast } = useToast();
  const { connectionStatus } = useSocket();
  
  // Filter and pagination state
  const [search, setSearch] = useState("");
  const [languageFilter, setLanguageFilter] = useState("__all__");
  const [categoryFilter, setCategoryFilter] = useState("__all__");
  const [visibilityFilter, setVisibilityFilter] = useState("__all__"); // all, public, private
  const [templateFilter, setTemplateFilter] = useState(showTemplatesOnly ? "true" : "__all__");
  const [sortField, setSortField] = useState<SortField>("updatedAt");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = compactView ? 20 : 10;

  // Dialog state
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [editDialogOpen, setEditDialogOpen] = useState(false);
  const [selectedScript, setSelectedScript] = useState<Script | null>(null);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);

  // Form state
  const [newTagInput, setNewTagInput] = useState("");

  // React Hook Form setup
  const form = useForm<ScriptFormData>({
    resolver: zodResolver(scriptFormSchema),
    defaultValues: {
      name: "",
      description: "",
      content: "",
      language: "lua",
      category: null,
      tags: [],
      isPublic: false,
      isTemplate: false,
      templateDescription: "",
    },
  });

  // WebSocket subscription for real-time script updates
  useEffect(() => {
    if (!connectionStatus) return;

    const handleScriptEvents = (message: any) => {
      // Handle script-related events
      if (['NEW_SCRIPT', 'PUBLIC_SCRIPT_CREATED', 'SCRIPT_UPDATED', 'PUBLIC_SCRIPT_UPDATED', 'SCRIPT_DELETED', 'PUBLIC_SCRIPT_DELETED'].includes(message.type)) {
        console.log(`[SCRIPTS] Received WebSocket event: ${message.type}`);
        
        // Invalidate and refetch scripts list
        queryClient.invalidateQueries({ queryKey: ['/api/scripts'] });
        queryClient.invalidateQueries({ queryKey: ['/api/scripts/categories'] });
        
        // Show toast for relevant events
        if (message.type === 'NEW_SCRIPT' && message.data?.name) {
          toast({
            title: "New Script",
            description: `"${message.data.name}" was created`,
          });
        }
      }
    };

    // Subscribe to WebSocket messages via custom events dispatched by SocketProvider
    const handleWebSocketMessage = (event: CustomEvent) => {
      handleScriptEvents(event.detail);
    };

    window.addEventListener('websocket-message', handleWebSocketMessage as EventListener);
    
    return () => {
      window.removeEventListener('websocket-message', handleWebSocketMessage as EventListener);
    };
  }, [connectionStatus, toast]);

  // Queries
  const { data: scripts, isLoading } = useQuery<Script[]>({
    queryKey: ["/api/scripts"],
    refetchInterval: 30000, // Refresh every 30 seconds
  });

  const { data: categories } = useQuery<{ category: string | null; count: number }[]>({
    queryKey: ["/api/scripts/categories"],
  });

  // Mutations
  const createScriptMutation = useMutation({
    mutationFn: async (data: ScriptFormData) => {
      return apiRequest("POST", "/api/scripts", data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/scripts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scripts/categories"] });
      toast({
        title: "Script Created",
        description: "Your script has been created successfully.",
      });
      setCreateDialogOpen(false);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Create Failed",
        description: error.response?.data?.message || "Failed to create script. Please try again.",
        variant: "destructive",
      });
    },
  });

  const updateScriptMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: Partial<ScriptFormData> }) => {
      return apiRequest("PUT", `/api/scripts/${id}`, data);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/scripts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scripts/categories"] });
      toast({
        title: "Script Updated",
        description: "Your script has been updated successfully.",
      });
      setEditDialogOpen(false);
      setSelectedScript(null);
      form.reset();
    },
    onError: (error: any) => {
      toast({
        title: "Update Failed",
        description: error.response?.data?.message || "Failed to update script. Please try again.",
        variant: "destructive",
      });
    },
  });

  const deleteScriptMutation = useMutation({
    mutationFn: async (id: string) => {
      return apiRequest("DELETE", `/api/scripts/${id}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/scripts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scripts/categories"] });
      toast({
        title: "Script Deleted",
        description: "The script has been deleted successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Delete Failed",
        description: error.response?.data?.message || "Failed to delete script. Please try again.",
        variant: "destructive",
      });
    },
  });

  const duplicateScriptMutation = useMutation({
    mutationFn: async (script: Script) => {
      const duplicateData = {
        name: `${script.name} (Copy)`,
        description: script.description,
        content: script.content,
        language: script.language,
        category: script.category,
        tags: script.tags || [],
        isPublic: false, // Always start duplicates as private
        isTemplate: false, // Don't duplicate template status
        templateDescription: "",
      };
      return apiRequest("POST", "/api/scripts", duplicateData);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/scripts"] });
      queryClient.invalidateQueries({ queryKey: ["/api/scripts/categories"] });
      toast({
        title: "Script Duplicated",
        description: "The script has been duplicated successfully.",
      });
    },
    onError: (error: any) => {
      toast({
        title: "Duplicate Failed",
        description: error.response?.data?.message || "Failed to duplicate script. Please try again.",
        variant: "destructive",
      });
    },
  });

  // Filter and sort scripts
  const filteredAndSortedScripts = useMemo(() => {
    if (!scripts) return [];

    let filtered = scripts.filter(script => {
      // Text search in name, description, and content
      const searchMatch = search === "" || 
        script.name.toLowerCase().includes(search.toLowerCase()) ||
        script.description?.toLowerCase().includes(search.toLowerCase()) ||
        script.content.toLowerCase().includes(search.toLowerCase()) ||
        script.tags?.some(tag => tag.toLowerCase().includes(search.toLowerCase()));
      
      const languageMatch = languageFilter === "__all__" || script.language === languageFilter;
      const categoryMatch = categoryFilter === "__all__" || script.category === categoryFilter;
      
      let visibilityMatch = true;
      if (visibilityFilter === "public") visibilityMatch = script.isPublic;
      else if (visibilityFilter === "private") visibilityMatch = !script.isPublic;
      
      let templateMatch = true;
      if (templateFilter === "true") templateMatch = script.isTemplate;
      else if (templateFilter === "false") templateMatch = !script.isTemplate;

      return searchMatch && languageMatch && categoryMatch && visibilityMatch && templateMatch;
    });

    // Sort
    filtered.sort((a, b) => {
      let aVal: any = a[sortField];
      let bVal: any = b[sortField];

      // Handle date fields
      if (sortField === "createdAt" || sortField === "updatedAt") {
        aVal = new Date(aVal).getTime();
        bVal = new Date(bVal).getTime();
      } else if (typeof aVal === "string") {
        aVal = aVal.toLowerCase();
      } else if (typeof bVal === "string") {
        bVal = bVal.toLowerCase();
      }

      if (sortDirection === "asc") {
        return aVal < bVal ? -1 : aVal > bVal ? 1 : 0;
      } else {
        return aVal > bVal ? -1 : aVal < bVal ? 1 : 0;
      }
    });

    return filtered;
  }, [scripts, search, languageFilter, categoryFilter, visibilityFilter, templateFilter, sortField, sortDirection]);

  // Pagination
  const paginatedScripts = useMemo(() => {
    const startIndex = (currentPage - 1) * itemsPerPage;
    return filteredAndSortedScripts.slice(startIndex, startIndex + itemsPerPage);
  }, [filteredAndSortedScripts, currentPage, itemsPerPage]);

  const totalPages = Math.ceil(filteredAndSortedScripts.length / itemsPerPage);

  // Helper functions
  const handleSort = (field: SortField) => {
    if (field === sortField) {
      setSortDirection(prev => prev === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  const handleCreateScript = (data: ScriptFormData) => {
    console.log('Creating script with data:', data);
    console.log('Form errors:', form.formState.errors);
    createScriptMutation.mutate(data);
  };

  const handleEditScript = (script: Script) => {
    setSelectedScript(script);
    form.reset({
      name: script.name,
      description: script.description || "",
      content: script.content,
      language: script.language,
      category: script.category || "",
      tags: script.tags || [],
      isPublic: script.isPublic,
      isTemplate: script.isTemplate,
      templateDescription: script.templateDescription || "",
    });
    setEditDialogOpen(true);
  };

  const handleUpdateScript = (data: ScriptFormData) => {
    if (!selectedScript) return;
    updateScriptMutation.mutate({ id: selectedScript.id, data });
  };

  const handleViewScript = (script: Script) => {
    setSelectedScript(script);
    setViewDialogOpen(true);
  };

  const handleDuplicateScript = (script: Script) => {
    duplicateScriptMutation.mutate(script);
  };

  const handleDeleteScript = (id: string) => {
    deleteScriptMutation.mutate(id);
  };

  const addTag = () => {
    if (newTagInput.trim() && !form.getValues("tags")?.includes(newTagInput.trim())) {
      const currentTags = form.getValues("tags") || [];
      form.setValue("tags", [...currentTags, newTagInput.trim()]);
      setNewTagInput("");
    }
  };

  const removeTag = (tagToRemove: string) => {
    const currentTags = form.getValues("tags") || [];
    form.setValue("tags", currentTags.filter(tag => tag !== tagToRemove));
  };

  const clearAllFilters = () => {
    setSearch("");
    setLanguageFilter("__all__");
    setCategoryFilter("__all__");
    setVisibilityFilter("__all__");
    setTemplateFilter(showTemplatesOnly ? "true" : "__all__");
    setCurrentPage(1);
  };

  // Get unique languages from scripts
  const uniqueLanguages = useMemo(() => {
    if (!scripts) return [];
    return Array.from(new Set(scripts.map(s => s.language))).sort();
  }, [scripts]);

  // Get unique categories from API
  const uniqueCategories = useMemo(() => {
    if (!categories) return [];
    return categories.map(c => c.category).filter(Boolean).sort();
  }, [categories]);

  return (
    <Card className="w-full">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Code className="h-5 w-5" />
            Scripts Management
          </CardTitle>
          <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
            <DialogTrigger asChild>
              <Button data-testid="button-create-script">
                <Plus className="h-4 w-4 mr-2" />
                New Script
              </Button>
            </DialogTrigger>
            <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" data-testid="dialog-create-script">
              <DialogHeader>
                <DialogTitle>Create New Script</DialogTitle>
                <DialogDescription>
                  Fill in the details below to create a new script. You can set privacy options and organize your script with categories and tags. Fields marked with * are required.
                </DialogDescription>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto">
                <Form {...form}>
                  <form onSubmit={form.handleSubmit(handleCreateScript)} className="space-y-4 h-full flex flex-col">
                    <div className="flex-1 overflow-y-auto">
                      <Tabs defaultValue="basic" className="w-full">
                        <TabsList className="grid w-full grid-cols-3">
                          <TabsTrigger value="basic">Basic Info</TabsTrigger>
                          <TabsTrigger value="content">Content</TabsTrigger>
                          <TabsTrigger value="settings">Settings</TabsTrigger>
                        </TabsList>
                        
                        <TabsContent value="basic" className="space-y-4">
                          <FormField
                            control={form.control}
                            name="name"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Script Name *</FormLabel>
                                <FormControl>
                                  <Input placeholder="Enter script name" {...field} data-testid="input-script-name" />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          
                          <FormField
                            control={form.control}
                            name="description"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Description</FormLabel>
                                <FormControl>
                                  <Textarea placeholder="Describe what this script does..." {...field} value={field.value || ''} data-testid="textarea-script-description" />
                                </FormControl>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                          
                          <div className="grid grid-cols-2 gap-4">
                            <FormField
                              control={form.control}
                              name="language"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Language</FormLabel>
                                  <Select onValueChange={field.onChange} defaultValue={field.value || ''}>
                                    <FormControl>
                                      <SelectTrigger data-testid="select-script-language">
                                        <SelectValue placeholder="Select language" />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      {SUPPORTED_LANGUAGES.map((lang) => (
                                        <SelectItem key={lang} value={lang}>{lang}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                            
                            <FormField
                              control={form.control}
                              name="category"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Category</FormLabel>
                                  <Select onValueChange={(value) => field.onChange(value === 'none' ? null : value)} value={field.value ?? 'none'}>
                                    <FormControl>
                                      <SelectTrigger data-testid="select-script-category">
                                        <SelectValue placeholder="Select category" />
                                      </SelectTrigger>
                                    </FormControl>
                                    <SelectContent>
                                      <SelectItem value="none">None</SelectItem>
                                      {SCRIPT_CATEGORIES.map((category) => (
                                        <SelectItem key={category} value={category}>{category}</SelectItem>
                                      ))}
                                    </SelectContent>
                                  </Select>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          </div>
                          
                          <div>
                            <Label>Tags</Label>
                            <div className="flex gap-2 mt-2">
                              <Input
                                placeholder="Add a tag..."
                                value={newTagInput}
                                onChange={(e) => setNewTagInput(e.target.value)}
                                onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                                data-testid="input-script-tag"
                              />
                              <Button type="button" onClick={addTag} variant="outline" data-testid="button-add-tag">
                                Add
                              </Button>
                            </div>
                            <div className="flex flex-wrap gap-2 mt-2">
                              {form.watch("tags")?.map((tag, index) => (
                                <Badge key={index} variant="secondary" className="cursor-pointer" onClick={() => removeTag(tag)} data-testid={`tag-${tag}`}>
                                  {tag} ✕
                                </Badge>
                              ))}
                            </div>
                          </div>
                        </TabsContent>
                        
                        <TabsContent value="content" className="space-y-4">
                          <FormField
                            control={form.control}
                            name="content"
                            render={({ field }) => (
                              <FormItem>
                                <FormLabel>Script Content *</FormLabel>
                                <FormControl>
                                  <Textarea 
                                    placeholder="Enter your script code here..." 
                                    className="min-h-[400px] font-mono text-sm"
                                    {...field} 
                                    data-testid="textarea-script-content"
                                  />
                                </FormControl>
                                <FormDescription>
                                  Write your {form.watch("language")} code here. The editor supports basic text editing.
                                </FormDescription>
                                <FormMessage />
                              </FormItem>
                            )}
                          />
                        </TabsContent>
                        
                        <TabsContent value="settings" className="space-y-4">
                          <FormField
                            control={form.control}
                            name="isPublic"
                            render={({ field }) => (
                              <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                <div className="space-y-0.5">
                                  <FormLabel className="text-base">Public Script</FormLabel>
                                  <FormDescription>
                                    Make this script visible to other users
                                  </FormDescription>
                                </div>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    data-testid="switch-script-public"
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                          
                          <FormField
                            control={form.control}
                            name="isTemplate"
                            render={({ field }) => (
                              <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                                <div className="space-y-0.5">
                                  <FormLabel className="text-base">Template Script</FormLabel>
                                  <FormDescription>
                                    Mark this script as a reusable template
                                  </FormDescription>
                                </div>
                                <FormControl>
                                  <Switch
                                    checked={field.value}
                                    onCheckedChange={field.onChange}
                                    data-testid="switch-script-template"
                                  />
                                </FormControl>
                              </FormItem>
                            )}
                          />
                          
                          {form.watch("isTemplate") && (
                            <FormField
                              control={form.control}
                              name="templateDescription"
                              render={({ field }) => (
                                <FormItem>
                                  <FormLabel>Template Description</FormLabel>
                                  <FormControl>
                                    <Textarea 
                                      placeholder="Describe how to use this template..." 
                                      {...field}
                                      value={field.value || ''}
                                      data-testid="textarea-template-description"
                                    />
                                  </FormControl>
                                  <FormDescription>
                                    Provide instructions on how others can use this template
                                  </FormDescription>
                                  <FormMessage />
                                </FormItem>
                              )}
                            />
                          )}
                        </TabsContent>
                      </Tabs>
                    </div>
                    
                    <DialogFooter className="mt-4">
                      <Button type="button" variant="outline" onClick={() => setCreateDialogOpen(false)}>
                        Cancel
                      </Button>
                      <Button type="submit" disabled={createScriptMutation.isPending} data-testid="button-save-script">
                        {createScriptMutation.isPending ? "Creating..." : "Create Script"}
                      </Button>
                    </DialogFooter>
                  </form>
                </Form>
              </div>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      
      <CardContent>
        {/* Filters */}
        <div className="space-y-4 mb-6">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="flex-1">
              <div className="relative">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search scripts by name, description, content, or tags..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="pl-8"
                  data-testid="input-search-scripts"
                />
              </div>
            </div>
            <Button variant="outline" onClick={clearAllFilters} data-testid="button-clear-filters">
              Clear Filters
            </Button>
          </div>
          
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Select value={languageFilter} onValueChange={setLanguageFilter}>
              <SelectTrigger data-testid="select-filter-language">
                <SelectValue placeholder="Language" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Languages</SelectItem>
                {uniqueLanguages.map((language) => (
                  <SelectItem key={language} value={language}>{language}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <Select value={categoryFilter} onValueChange={setCategoryFilter}>
              <SelectTrigger data-testid="select-filter-category">
                <SelectValue placeholder="Category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Categories</SelectItem>
                {uniqueCategories.map((category) => (
                  <SelectItem key={category || 'none'} value={category || ''}>{category || 'None'}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            <Select value={visibilityFilter} onValueChange={setVisibilityFilter}>
              <SelectTrigger data-testid="select-filter-visibility">
                <SelectValue placeholder="Visibility" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Scripts</SelectItem>
                <SelectItem value="public">Public Only</SelectItem>
                <SelectItem value="private">Private Only</SelectItem>
              </SelectContent>
            </Select>
            
            <Select value={templateFilter} onValueChange={setTemplateFilter}>
              <SelectTrigger data-testid="select-filter-template">
                <SelectValue placeholder="Template" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">All Scripts</SelectItem>
                <SelectItem value="true">Templates Only</SelectItem>
                <SelectItem value="false">Non-Templates</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-6">
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="text-2xl font-bold" data-testid="text-total-scripts">{filteredAndSortedScripts.length}</div>
            <div className="text-sm text-muted-foreground">Total Scripts</div>
          </div>
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="text-2xl font-bold" data-testid="text-public-scripts">
              {filteredAndSortedScripts.filter(s => s.isPublic).length}
            </div>
            <div className="text-sm text-muted-foreground">Public Scripts</div>
          </div>
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="text-2xl font-bold" data-testid="text-template-scripts">
              {filteredAndSortedScripts.filter(s => s.isTemplate).length}
            </div>
            <div className="text-sm text-muted-foreground">Templates</div>
          </div>
          <div className="bg-muted/50 rounded-lg p-3">
            <div className="text-2xl font-bold" data-testid="text-language-count">
              {uniqueLanguages.length}
            </div>
            <div className="text-sm text-muted-foreground">Languages</div>
          </div>
        </div>

        {/* Table */}
        {isLoading ? (
          <div className="space-y-3">
            {[...Array(5)].map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <>
            <div className="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead 
                      className="cursor-pointer select-none" 
                      onClick={() => handleSort("name")}
                      data-testid="header-sort-name"
                    >
                      <div className="flex items-center">
                        Name <ArrowUpDown className="ml-1 h-4 w-4" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer select-none" 
                      onClick={() => handleSort("language")}
                      data-testid="header-sort-language"
                    >
                      <div className="flex items-center">
                        Language <ArrowUpDown className="ml-1 h-4 w-4" />
                      </div>
                    </TableHead>
                    <TableHead 
                      className="cursor-pointer select-none" 
                      onClick={() => handleSort("category")}
                      data-testid="header-sort-category"
                    >
                      <div className="flex items-center">
                        Category <ArrowUpDown className="ml-1 h-4 w-4" />
                      </div>
                    </TableHead>
                    <TableHead>Tags</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead 
                      className="cursor-pointer select-none" 
                      onClick={() => handleSort("updatedAt")}
                      data-testid="header-sort-updated"
                    >
                      <div className="flex items-center">
                        Updated <ArrowUpDown className="ml-1 h-4 w-4" />
                      </div>
                    </TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginatedScripts.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="text-center py-8">
                        <div className="flex flex-col items-center gap-2">
                          <FileText className="h-8 w-8 text-muted-foreground" />
                          <div className="text-muted-foreground">No scripts found</div>
                          <Button variant="outline" onClick={clearAllFilters}>
                            Clear Filters
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ) : (
                    paginatedScripts.map((script) => (
                      <TableRow key={script.id} data-testid={`row-script-${script.id}`}>
                        <TableCell>
                          <div className="space-y-1">
                            <div className="font-medium flex items-center gap-2" data-testid={`text-script-name-${script.id}`}>
                              {script.name}
                              {script.isTemplate && <Star className="h-4 w-4 text-yellow-500" />}
                            </div>
                            {script.description && (
                              <div className="text-sm text-muted-foreground line-clamp-2" data-testid={`text-script-description-${script.id}`}>
                                {script.description}
                              </div>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" data-testid={`badge-language-${script.id}`}>
                            {script.language}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {script.category && (
                            <Badge variant="secondary" data-testid={`badge-category-${script.id}`}>
                              {script.category}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1">
                            {script.tags?.slice(0, 3).map((tag, index) => (
                              <Badge key={index} variant="outline" className="text-xs" data-testid={`badge-tag-${script.id}-${tag}`}>
                                {tag}
                              </Badge>
                            ))}
                            {script.tags && script.tags.length > 3 && (
                              <Badge variant="outline" className="text-xs">
                                +{script.tags.length - 3}
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            {script.isPublic ? (
                              <Badge variant="default" className="bg-green-500" data-testid={`badge-public-${script.id}`}>
                                <Globe className="h-3 w-3 mr-1" />
                                Public
                              </Badge>
                            ) : (
                              <Badge variant="secondary" data-testid={`badge-private-${script.id}`}>
                                <Lock className="h-3 w-3 mr-1" />
                                Private
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell data-testid={`text-updated-${script.id}`}>
                          {formatDateTimeTZ(script.updatedAt)}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleViewScript(script)}
                              data-testid={`button-view-${script.id}`}
                            >
                              <Eye className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleEditScript(script)}
                              data-testid={`button-edit-${script.id}`}
                            >
                              <Edit className="h-4 w-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDuplicateScript(script)}
                              disabled={duplicateScriptMutation.isPending}
                              data-testid={`button-duplicate-${script.id}`}
                            >
                              <Copy className="h-4 w-4" />
                            </Button>
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-destructive hover:text-destructive"
                                  data-testid={`button-delete-${script.id}`}
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent data-testid={`dialog-delete-confirm-${script.id}`}>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Delete Script</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    Are you sure you want to delete "{script.name}"? This action cannot be undone.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    onClick={() => handleDeleteScript(script.id)}
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    data-testid={`button-confirm-delete-${script.id}`}
                                  >
                                    Delete
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          </div>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between mt-4">
                <div className="text-sm text-muted-foreground" data-testid="text-pagination-info">
                  Showing {((currentPage - 1) * itemsPerPage) + 1} to {Math.min(currentPage * itemsPerPage, filteredAndSortedScripts.length)} of {filteredAndSortedScripts.length} results
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    data-testid="button-prev-page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                    Previous
                  </Button>
                  <div className="text-sm" data-testid="text-current-page">
                    Page {currentPage} of {totalPages}
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                    disabled={currentPage === totalPages}
                    data-testid="button-next-page"
                  >
                    Next
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>

      {/* Edit Dialog */}
      <Dialog open={editDialogOpen} onOpenChange={setEditDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" data-testid="dialog-edit-script">
          <DialogHeader>
            <DialogTitle>Edit Script: {selectedScript?.name}</DialogTitle>
            <DialogDescription>
              Update the script details, code content, and settings. Changes will be saved when you click Update Script.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto">
            <Form {...form}>
              <form onSubmit={form.handleSubmit(handleUpdateScript)} className="space-y-4 h-full flex flex-col">
                <div className="flex-1 overflow-y-auto">
                  <Tabs defaultValue="basic" className="w-full">
                    <TabsList className="grid w-full grid-cols-3">
                      <TabsTrigger value="basic">Basic Info</TabsTrigger>
                      <TabsTrigger value="content">Content</TabsTrigger>
                      <TabsTrigger value="settings">Settings</TabsTrigger>
                    </TabsList>
                  
                  <TabsContent value="basic" className="space-y-4">
                    <FormField
                      control={form.control}
                      name="name"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Script Name</FormLabel>
                          <FormControl>
                            <Input placeholder="Enter script name" {...field} data-testid="input-edit-script-name" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    
                    <FormField
                      control={form.control}
                      name="description"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Description</FormLabel>
                          <FormControl>
                            <Textarea placeholder="Describe what this script does..." {...field} value={field.value || ''} data-testid="textarea-edit-script-description" />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    
                    <div className="grid grid-cols-2 gap-4">
                      <FormField
                        control={form.control}
                        name="language"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Language</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger data-testid="select-edit-script-language">
                                  <SelectValue placeholder="Select language" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                {SUPPORTED_LANGUAGES.map((lang) => (
                                  <SelectItem key={lang} value={lang}>{lang}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                      
                      <FormField
                        control={form.control}
                        name="category"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Category</FormLabel>
                            <Select onValueChange={(value) => field.onChange(value === 'none' ? null : value)} value={field.value || 'none'}>
                              <FormControl>
                                <SelectTrigger data-testid="select-edit-script-category">
                                  <SelectValue placeholder="Select category" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="none">None</SelectItem>
                                {SCRIPT_CATEGORIES.map((category) => (
                                  <SelectItem key={category} value={category}>{category}</SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    </div>
                    
                    <div>
                      <Label>Tags</Label>
                      <div className="flex gap-2 mt-2">
                        <Input
                          placeholder="Add a tag..."
                          value={newTagInput}
                          onChange={(e) => setNewTagInput(e.target.value)}
                          onKeyPress={(e) => e.key === 'Enter' && (e.preventDefault(), addTag())}
                          data-testid="input-edit-script-tag"
                        />
                        <Button type="button" onClick={addTag} variant="outline" data-testid="button-edit-add-tag">
                          Add
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-2 mt-2">
                        {form.watch("tags")?.map((tag, index) => (
                          <Badge key={index} variant="secondary" className="cursor-pointer" onClick={() => removeTag(tag)} data-testid={`edit-tag-${tag}`}>
                            {tag} ✕
                          </Badge>
                        ))}
                      </div>
                    </div>
                  </TabsContent>
                  
                  <TabsContent value="content" className="space-y-4">
                    <FormField
                      control={form.control}
                      name="content"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Script Content</FormLabel>
                          <FormControl>
                            <Textarea 
                              placeholder="Enter your script code here..." 
                              className="min-h-[400px] font-mono text-sm"
                              {...field} 
                              data-testid="textarea-edit-script-content"
                            />
                          </FormControl>
                          <FormDescription>
                            Write your {form.watch("language")} code here. The editor supports basic text editing.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                  </TabsContent>
                  
                  <TabsContent value="settings" className="space-y-4">
                    <FormField
                      control={form.control}
                      name="isPublic"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">Public Script</FormLabel>
                            <FormDescription>
                              Make this script visible to other users
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="switch-edit-script-public"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    
                    <FormField
                      control={form.control}
                      name="isTemplate"
                      render={({ field }) => (
                        <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                          <div className="space-y-0.5">
                            <FormLabel className="text-base">Template Script</FormLabel>
                            <FormDescription>
                              Mark this script as a reusable template
                            </FormDescription>
                          </div>
                          <FormControl>
                            <Switch
                              checked={field.value}
                              onCheckedChange={field.onChange}
                              data-testid="switch-edit-script-template"
                            />
                          </FormControl>
                        </FormItem>
                      )}
                    />
                    
                    {form.watch("isTemplate") && (
                      <FormField
                        control={form.control}
                        name="templateDescription"
                        render={({ field }) => (
                          <FormItem>
                            <FormLabel>Template Description</FormLabel>
                            <FormControl>
                              <Textarea 
                                placeholder="Describe how to use this template..." 
                                {...field}
                                value={field.value || ''}
                                data-testid="textarea-edit-template-description"
                              />
                            </FormControl>
                            <FormDescription>
                              Provide instructions on how others can use this template
                            </FormDescription>
                            <FormMessage />
                          </FormItem>
                        )}
                      />
                    )}
                  </TabsContent>
                </Tabs>
                </div>
                
                <DialogFooter className="mt-4">
                  <Button type="button" variant="outline" onClick={() => setEditDialogOpen(false)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={updateScriptMutation.isPending} data-testid="button-update-script">
                    {updateScriptMutation.isPending ? "Updating..." : "Update Script"}
                  </Button>
                </DialogFooter>
              </form>
            </Form>
          </div>
        </DialogContent>
      </Dialog>

      {/* View Dialog */}
      <Dialog open={viewDialogOpen} onOpenChange={setViewDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col" data-testid="dialog-view-script">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedScript?.name}
              {selectedScript?.isTemplate && <Star className="h-4 w-4 text-yellow-500" />}
              {selectedScript?.isPublic ? (
                <Badge variant="default" className="bg-green-500">
                  <Globe className="h-3 w-3 mr-1" />
                  Public
                </Badge>
              ) : (
                <Badge variant="secondary">
                  <Lock className="h-3 w-3 mr-1" />
                  Private
                </Badge>
              )}
            </DialogTitle>
            <DialogDescription>
              View the complete script details, including code content, metadata, and settings. This is a read-only view of the script.
            </DialogDescription>
          </DialogHeader>
          <div className="flex-1 overflow-y-auto space-y-4">
            {selectedScript && (
              <>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label>Language</Label>
                    <div className="mt-1">
                      <Badge variant="outline" data-testid="text-view-language">{selectedScript.language}</Badge>
                    </div>
                  </div>
                  <div>
                    <Label>Category</Label>
                    <div className="mt-1">
                      {selectedScript.category ? (
                        <Badge variant="secondary" data-testid="text-view-category">{selectedScript.category}</Badge>
                      ) : (
                        <span className="text-muted-foreground">None</span>
                      )}
                    </div>
                  </div>
                </div>
                
                {selectedScript.description && (
                  <div>
                    <Label>Description</Label>
                    <div className="mt-1 p-3 bg-muted/50 rounded-md" data-testid="text-view-description">
                      {selectedScript.description}
                    </div>
                  </div>
                )}
                
                {selectedScript.tags && selectedScript.tags.length > 0 && (
                  <div>
                    <Label>Tags</Label>
                    <div className="flex flex-wrap gap-2 mt-1">
                      {selectedScript.tags.map((tag, index) => (
                        <Badge key={index} variant="outline" data-testid={`view-tag-${tag}`}>{tag}</Badge>
                      ))}
                    </div>
                  </div>
                )}
                
                {selectedScript.isTemplate && selectedScript.templateDescription && (
                  <div>
                    <Label>Template Instructions</Label>
                    <div className="mt-1 p-3 bg-yellow-50 dark:bg-yellow-900/20 rounded-md border border-yellow-200 dark:border-yellow-800" data-testid="text-view-template-description">
                      {selectedScript.templateDescription}
                    </div>
                  </div>
                )}
                
                <div>
                  <Label>Script Content</Label>
                  <div className="mt-1">
                    <Textarea 
                      value={selectedScript.content}
                      readOnly
                      className="min-h-[400px] font-mono text-sm"
                      data-testid="textarea-view-content"
                    />
                  </div>
                </div>
                
                <div className="grid grid-cols-2 gap-4 text-sm text-muted-foreground">
                  <div>
                    <Label>Created</Label>
                    <div className="mt-1" data-testid="text-view-created">{formatDateTimeTZ(selectedScript.createdAt)}</div>
                  </div>
                  <div>
                    <Label>Last Updated</Label>
                    <div className="mt-1" data-testid="text-view-updated">{formatDateTimeTZ(selectedScript.updatedAt)}</div>
                  </div>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setViewDialogOpen(false)}>
              Close
            </Button>
            {selectedScript && (
              <Button onClick={() => handleEditScript(selectedScript)} data-testid="button-view-edit">
                <Edit className="h-4 w-4 mr-2" />
                Edit Script
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}