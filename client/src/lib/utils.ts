import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function exportToCSV(data: any[], filename: string, onError?: (message: string) => void, onSuccess?: (message: string) => void) {
  if (!data.length) {
    onError?.("No data to export");
    return;
  }

  // Sanitize filename to prevent issues with illegal characters
  const sanitizedFilename = sanitizeFilename(filename);

  // Create CSV content with proper escaping and security measures
  const headers = Object.keys(data[0]);
  const csvContent = [
    headers.map(header => escapeCSVField(header)),
    ...data.map(row => headers.map(header => {
      const value = row[header];
      let stringValue = '';
      
      // Handle special formatting for certain fields
      if (value instanceof Date) {
        stringValue = value.toISOString();
      } else {
        stringValue = value?.toString() || '';
      }
      
      return escapeCSVField(stringValue);
    }))
  ];

  // Convert to CSV string with proper line endings
  const csvString = '\uFEFF' + csvContent.map(row => row.join(',')).join('\r\n');
  
  try {
    // Create and trigger download
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    try {
      link.setAttribute('href', url);
      link.setAttribute('download', sanitizedFilename);
      link.style.visibility = 'hidden';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      onSuccess?.(`CSV file "${sanitizedFilename}" downloaded successfully`);
    } finally {
      // Release the blob URL to prevent memory leak
      URL.revokeObjectURL(url);
    }
  } catch (error) {
    onError?.("Failed to download CSV file");
  }
}

function escapeCSVField(value: string): string {
  if (!value) return '';
  
  // Prevent CSV injection by prefixing dangerous characters with single quote
  if (/^[=+\-@]/.test(value)) {
    value = "'" + value;
  }
  
  // Check if field needs quoting (contains comma, quote, newline, or carriage return)
  const needsQuoting = /[",\r\n]/.test(value);
  
  if (needsQuoting) {
    // Escape quotes by doubling them and wrap in quotes
    return '"' + value.replace(/"/g, '""') + '"';
  }
  
  return value;
}

function sanitizeFilename(filename: string): string {
  // Replace invalid characters with underscore and limit length
  let sanitized = filename
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/_{2,}/g, '_') // Replace multiple underscores with single
    .replace(/^_+|_+$/g, '') // Remove leading/trailing underscores
    .substring(0, 200); // Limit filename length
  
  // Ensure it has .csv extension
  if (!sanitized.endsWith('.csv')) {
    sanitized += '.csv';
  }
  
  return sanitized;
}
