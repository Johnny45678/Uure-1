import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function exportToCSV(data: any[], filename: string) {
  if (!data.length) {
    alert("No data to export");
    return;
  }

  // Create CSV content
  const headers = Object.keys(data[0]);
  const csvContent = [
    headers,
    ...data.map(row => headers.map(header => {
      const value = row[header];
      // Handle special formatting for certain fields
      if (value instanceof Date) {
        return value.toISOString();
      }
      // Escape commas and quotes in string values
      if (typeof value === 'string' && (value.includes(',') || value.includes('"'))) {
        return `"${value.replace(/"/g, '""')}"`;
      }
      return value?.toString() || '';
    }))
  ];

  // Convert to CSV string
  const csvString = csvContent.map(row => row.join(',')).join('\n');
  
  // Create and trigger download
  const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.setAttribute('href', url);
  link.setAttribute('download', filename);
  link.style.visibility = 'hidden';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
