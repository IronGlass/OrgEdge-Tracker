import * as React from "react";
import {
  ColumnDef,
  ColumnFiltersState,
  SortingState,
  VisibilityState,
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { 
  ArrowUpDown, 
  ChevronDown, 
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  MoreHorizontal, 
  Search,
  CheckCircle,
  AlertCircle,
  Clock,
  ExternalLink,
  MapPin,
  Building2,
  Users,
  Pencil,
  Trash2,
  Save,
  Loader2
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { Organization } from "@shared/schema";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { updateOrganization, bulkUpdatePreview, bulkUpdateOrganizations } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import { Replace } from "lucide-react";

const columns: ColumnDef<Organization>[] = [
  {
    id: "select",
    header: ({ table }) => (
      <Checkbox
        checked={
          table.getIsAllPageRowsSelected() ||
          (table.getIsSomePageRowsSelected() && "indeterminate")
        }
        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
        aria-label="Select all"
      />
    ),
    cell: ({ row }) => (
      <Checkbox
        checked={row.getIsSelected()}
        onCheckedChange={(value) => row.toggleSelected(!!value)}
        aria-label="Select row"
      />
    ),
    enableSorting: false,
    enableHiding: false,
  },
  {
    accessorKey: "name",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Organization
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => (
      <div className="flex flex-col">
        <span className="font-medium text-foreground">{row.getValue("name")}</span>
        <span className="text-xs text-muted-foreground flex items-center gap-1">
          {row.original.source === 'Wikidata' && <span className="w-1.5 h-1.5 rounded-full bg-blue-500"/>}
          {row.original.source}
        </span>
      </div>
    ),
  },
  {
    accessorKey: "status",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Status
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => {
      const status = row.getValue("status") as string;
      return (
        <div className="flex items-center">
          {status === 'verified' && <Badge variant="outline" className="badge-success gap-1"><CheckCircle className="w-3 h-3" /> Verified</Badge>}
          {status === 'review_needed' && <Badge variant="outline" className="badge-warning gap-1"><AlertCircle className="w-3 h-3" /> Review</Badge>}
          {status === 'enriching' && <Badge variant="outline" className="bg-blue-50 text-blue-600 border-blue-200 gap-1"><Clock className="w-3 h-3 animate-pulse" /> Processing</Badge>}
          {status === 'pending' && <Badge variant="outline" className="badge-neutral">Pending</Badge>}
          {status === 'removal' && <Badge variant="outline" className="bg-red-50 text-red-600 border-red-200 gap-1"><Trash2 className="w-3 h-3" /> Removal</Badge>}
        </div>
      );
    },
  },
  {
    accessorKey: "confidenceScore",
    header: ({ column }) => {
      return (
        <Button
          variant="ghost"
          onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
          className="text-xs"
        >
          Confidence
          <ArrowUpDown className="ml-2 h-3 w-3" />
        </Button>
      )
    },
    cell: ({ row }) => {
      const score = parseFloat(row.getValue("confidenceScore"));
      const percentage = Math.round(score * 100);
      let colorClass = "bg-green-500";
      if (score < 0.7) colorClass = "bg-amber-500";
      if (score < 0.5) colorClass = "bg-red-500";
      if (score === 0) return <span className="text-xs text-muted-foreground">-</span>;

      return (
        <div className="flex items-center gap-2">
          <div className="h-1.5 w-16 bg-secondary rounded-full overflow-hidden">
            <div className={cn("h-full rounded-full", colorClass)} style={{ width: `${percentage}%` }} />
          </div>
          <span className="text-xs font-mono text-muted-foreground">{percentage}%</span>
        </div>
      );
    },
  },
  {
    accessorKey: "country",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Country
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => row.getValue("country") || <span className="text-muted-foreground italic text-xs">Missing</span>,
  },
  {
    accessorKey: "hqLocation",
    header: "HQ",
    cell: ({ row }) => (
      <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
        {row.getValue("hqLocation") ? <MapPin className="w-3 h-3" /> : null}
        <span className="truncate max-w-[120px]">{row.getValue("hqLocation") || "-"}</span>
      </div>
    ),
  },
  {
    accessorKey: "type",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Type
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => {
       const type = row.getValue("type") as string;
       const subtype = row.original.subtype;
       if (!type) return <span className="text-muted-foreground italic text-xs">Missing</span>;
       return (
         <div className="flex flex-col">
           <span className="text-xs font-medium">{type}</span>
           <span className="text-[10px] text-muted-foreground">{subtype}</span>
         </div>
       )
    }
  },
  {
    accessorKey: "employeeCount",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Employees
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => {
      const count = row.getValue("employeeCount") as number;
      if (!count) return <span className="text-muted-foreground italic text-xs">Unknown</span>;
      return (
        <div className="flex items-center gap-1.5 text-xs">
          <Users className="w-3 h-3 text-muted-foreground" />
          {count.toLocaleString()}
        </div>
      )
    }
  },
  {
    accessorKey: "foundingYear",
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="text-xs -ml-3"
      >
        Founded
        <ArrowUpDown className="ml-2 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => row.getValue("foundingYear") || <span className="text-muted-foreground italic text-xs">-</span>,
  },
  {
    accessorKey: "state",
    header: "State",
    cell: ({ row }) => {
      const country = row.original.country;
      const state = row.getValue("state") as string;
      const isUSA = country === "United States" || country === "USA" || country === "US";
      if (!isUSA) return <span className="text-muted-foreground text-xs">-</span>;
      return state || <span className="text-muted-foreground italic text-xs">Missing</span>;
    },
  },
  {
    accessorKey: "parentCompany",
    header: "Parent Company",
    cell: ({ row }) => {
      const parent = row.getValue("parentCompany") as string;
      if (!parent) return <span className="text-muted-foreground text-xs">-</span>;
      return (
        <div className="flex items-center gap-1.5 text-xs">
          <Building2 className="w-3 h-3 text-muted-foreground" />
          <span className="truncate max-w-[120px]">{parent}</span>
        </div>
      );
    },
  },
];

const createActionsColumn = (onDelete?: (id: string) => void, onEdit?: (org: Organization) => void): ColumnDef<Organization> => ({
  id: "actions",
  enableHiding: false,
  cell: ({ row }) => {
    const org = row.original;

    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="h-8 w-8 p-0" data-testid={`button-actions-${org.id}`}>
            <span className="sr-only">Open menu</span>
            <MoreHorizontal className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuLabel>Actions</DropdownMenuLabel>
          <DropdownMenuItem
            onClick={() => navigator.clipboard.writeText(org.id)}
          >
            Copy Org ID
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem>Verify Data</DropdownMenuItem>
          <DropdownMenuItem onClick={() => onEdit?.(org)} data-testid={`button-edit-${org.id}`}>
            <Pencil className="w-4 h-4 mr-2" />
            Edit Manually
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem 
            className="text-red-600"
            onClick={() => onDelete?.(org.id)}
            data-testid={`button-delete-${org.id}`}
          >
            <Trash2 className="w-4 h-4 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  },
});

interface OrgTableProps {
  data: Organization[];
  onDelete?: (id: string) => void | Promise<void>;
}

interface EditFormData {
  country: string;
  state: string;
  hqLocation: string;
  type: string;
  subtype: string;
  employeeCount: string;
  foundingYear: string;
  parentCompany: string;
}

export function OrgTable({ data, onDelete }: OrgTableProps) {
  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>([]);
  const [columnVisibility, setColumnVisibility] = React.useState<VisibilityState>({});
  const [rowSelection, setRowSelection] = React.useState({});
  const [statusFilter, setStatusFilter] = React.useState<string | null>(null);
  const [editingOrg, setEditingOrg] = React.useState<Organization | null>(null);
  const [isDeletingSelected, setIsDeletingSelected] = React.useState(false);
  const [bulkUpdateOpen, setBulkUpdateOpen] = React.useState(false);
  const [bulkField, setBulkField] = React.useState("country");
  const [bulkOldValue, setBulkOldValue] = React.useState("");
  const [bulkNewValue, setBulkNewValue] = React.useState("");
  const [bulkPreviewCount, setBulkPreviewCount] = React.useState<number | null>(null);
  const [isPreviewingBulk, setIsPreviewingBulk] = React.useState(false);
  const [editForm, setEditForm] = React.useState<EditFormData>({
    country: "",
    state: "",
    hqLocation: "",
    type: "",
    subtype: "",
    employeeCount: "",
    foundingYear: "",
    parentCompany: "",
  });

  const queryClient = useQueryClient();
  const { toast } = useToast();

  const updateMutation = useMutation({
    mutationFn: (data: { id: string; updates: Partial<Organization> }) =>
      updateOrganization(data.id, data.updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      setEditingOrg(null);
      toast({
        title: "Organization Updated",
        description: "Changes saved successfully.",
      });
    },
    onError: () => {
      toast({
        title: "Update Failed",
        description: "Failed to save changes. Please try again.",
        variant: "destructive",
      });
    },
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: (data: { field: string; oldValue: string; newValue: string }) =>
      bulkUpdateOrganizations(data.field, data.oldValue, data.newValue),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["organizations"] });
      queryClient.invalidateQueries({ queryKey: ["stats"] });
      setBulkUpdateOpen(false);
      setBulkOldValue("");
      setBulkNewValue("");
      setBulkPreviewCount(null);
      toast({
        title: "Bulk Update Complete",
        description: result.message,
      });
    },
    onError: () => {
      toast({
        title: "Bulk Update Failed",
        description: "Failed to apply bulk update. Please try again.",
        variant: "destructive",
      });
    },
  });

  const handleBulkPreview = async () => {
    if (!bulkOldValue.trim()) return;
    setIsPreviewingBulk(true);
    try {
      const result = await bulkUpdatePreview(bulkField, bulkOldValue.trim());
      setBulkPreviewCount(result.count);
    } catch {
      toast({
        title: "Preview Failed",
        description: "Could not check matching records.",
        variant: "destructive",
      });
    } finally {
      setIsPreviewingBulk(false);
    }
  };

  const handleBulkUpdate = () => {
    if (!bulkOldValue.trim() || !bulkNewValue.trim()) return;
    bulkUpdateMutation.mutate({
      field: bulkField,
      oldValue: bulkOldValue.trim(),
      newValue: bulkNewValue.trim(),
    });
  };

  const bulkFieldLabels: Record<string, string> = {
    country: "Country",
    state: "State",
    hqLocation: "HQ Location",
    type: "Type",
    subtype: "Subtype",
    parentCompany: "Parent Company",
    source: "Data Source",
    status: "Status",
    name: "Name",
  };

  const handleEdit = (org: Organization) => {
    setEditingOrg(org);
    setEditForm({
      country: org.country || "",
      state: org.state || "",
      hqLocation: org.hqLocation || "",
      type: org.type || "",
      subtype: org.subtype || "",
      employeeCount: org.employeeCount?.toString() || "",
      foundingYear: org.foundingYear?.toString() || "",
      parentCompany: org.parentCompany || "",
    });
  };

  const handleSaveEdit = () => {
    if (!editingOrg) return;

    const validTypes = ["Industry", "University/College", "Nonprofit", "Government"] as const;
    const typeValue = validTypes.includes(editForm.type as any) 
      ? (editForm.type as typeof validTypes[number]) 
      : editingOrg.type;

    const updates: Partial<Organization> = {
      country: editForm.country || null,
      state: editForm.state || null,
      hqLocation: editForm.hqLocation || null,
      type: typeValue,
      subtype: editForm.subtype || null,
      employeeCount: editForm.employeeCount ? parseInt(editForm.employeeCount) : null,
      foundingYear: editForm.foundingYear ? parseInt(editForm.foundingYear) : null,
      parentCompany: editForm.parentCompany || null,
      status: "verified",
      confidenceScore: 1.0,
    };

    updateMutation.mutate({ id: editingOrg.id, updates });
  };

  const allColumns = React.useMemo(() => [...columns, createActionsColumn(onDelete, handleEdit)], [onDelete]);

  const table = useReactTable({
    data,
    columns: allColumns,
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    getCoreRowModel: getCoreRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    onColumnVisibilityChange: setColumnVisibility,
    onRowSelectionChange: setRowSelection,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      rowSelection,
    },
  });

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
            <div className="relative w-64">
                <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                placeholder="Filter organizations..."
                value={(table.getColumn("name")?.getFilterValue() as string) ?? ""}
                onChange={(event) =>
                    table.getColumn("name")?.setFilterValue(event.target.value)
                }
                className="pl-8"
                />
            </div>
            
            <DropdownMenu>
                <DropdownMenuTrigger asChild>
                    <Button variant="outline" size="sm" className="h-9 gap-2" data-testid="button-status-filter">
                         {statusFilter ? statusFilter : "Status"} <ChevronDown className="h-3 w-3" />
                    </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter(null);
                        table.getColumn("status")?.setFilterValue(undefined);
                      }}
                      data-testid="filter-status-all"
                    >
                      All Statuses
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter("Verified");
                        table.getColumn("status")?.setFilterValue("verified");
                      }}
                      data-testid="filter-status-verified"
                    >
                      Verified
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter("Review Needed");
                        table.getColumn("status")?.setFilterValue("review_needed");
                      }}
                      data-testid="filter-status-review"
                    >
                      Review Needed
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter("Pending");
                        table.getColumn("status")?.setFilterValue("pending");
                      }}
                      data-testid="filter-status-pending"
                    >
                      Pending
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter("Processing");
                        table.getColumn("status")?.setFilterValue("enriching");
                      }}
                      data-testid="filter-status-processing"
                    >
                      Processing
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      onClick={() => {
                        setStatusFilter("Removal");
                        table.getColumn("status")?.setFilterValue("removal");
                      }}
                      data-testid="filter-status-removal"
                    >
                      Removal
                    </DropdownMenuItem>
                </DropdownMenuContent>
            </DropdownMenu>
        </div>
        
        <div className="flex items-center gap-2">
            <div className="text-sm text-muted-foreground">
                {table.getFilteredSelectedRowModel().rows.length} of{" "}
                {table.getFilteredRowModel().rows.length} row(s) selected.
            </div>
            {table.getFilteredSelectedRowModel().rows.length > 0 && onDelete && (
              <Button
                variant="destructive"
                size="sm"
                className="gap-2"
                disabled={isDeletingSelected}
                onClick={async () => {
                  const selectedRows = table.getFilteredSelectedRowModel().rows;
                  const count = selectedRows.length;
                  if (confirm(`Are you sure you want to delete ${count} organization${count > 1 ? 's' : ''}? This cannot be undone.`)) {
                    setIsDeletingSelected(true);
                    try {
                      for (const row of selectedRows) {
                        await onDelete(row.original.id);
                      }
                      setRowSelection({});
                      toast({
                        title: "Deleted",
                        description: `${count} organization${count > 1 ? 's' : ''} deleted successfully.`,
                      });
                    } catch (error) {
                      toast({
                        title: "Error",
                        description: "Failed to delete some organizations.",
                        variant: "destructive",
                      });
                    } finally {
                      setIsDeletingSelected(false);
                    }
                  }
                }}
                data-testid="button-delete-selected"
              >
                {isDeletingSelected ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
                Delete Selected ({table.getFilteredSelectedRowModel().rows.length})
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="gap-2"
              onClick={() => {
                setBulkUpdateOpen(true);
                setBulkPreviewCount(null);
                setBulkOldValue("");
                setBulkNewValue("");
              }}
              data-testid="button-bulk-update"
            >
              <Replace className="w-4 h-4" />
              Find & Replace
            </Button>
            <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" className="ml-auto">
                Columns <ChevronDown className="ml-2 h-4 w-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                {table
                .getAllColumns()
                .filter((column) => column.getCanHide())
                .map((column) => {
                    return (
                    <DropdownMenuCheckboxItem
                        key={column.id}
                        className="capitalize"
                        checked={column.getIsVisible()}
                        onCheckedChange={(value) =>
                        column.toggleVisibility(!!value)
                        }
                    >
                        {column.id}
                    </DropdownMenuCheckboxItem>
                    );
                })}
            </DropdownMenuContent>
            </DropdownMenu>
        </div>
      </div>
      <div className="rounded-md border bg-card">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  return (
                    <TableHead key={header.id}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(
                            header.column.columnDef.header,
                            header.getContext()
                          )}
                    </TableHead>
                  );
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows?.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow
                  key={row.id}
                  data-state={row.getIsSelected() && "selected"}
                >
                  {row.getVisibleCells().map((cell) => (
                    <TableCell key={cell.id}>
                      {flexRender(
                        cell.column.columnDef.cell,
                        cell.getContext()
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell
                  colSpan={columns.length}
                  className="h-24 text-center"
                >
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <div className="flex items-center justify-between py-4">
        <div className="text-sm text-muted-foreground">
          Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}
        </div>
        <div className="flex items-center space-x-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
            data-testid="button-first-page"
          >
            <ChevronsLeft className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
            data-testid="button-prev-page"
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
            data-testid="button-next-page"
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.setPageIndex(table.getPageCount() - 1)}
            disabled={!table.getCanNextPage()}
            data-testid="button-last-page"
          >
            <ChevronsRight className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <Dialog open={!!editingOrg} onOpenChange={(open) => !open && setEditingOrg(null)}>
        <DialogContent className="sm:max-w-[600px]">
          <DialogHeader>
            <DialogTitle>Edit Organization</DialogTitle>
            <DialogDescription>
              Manually update the data for {editingOrg?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="country">Country</Label>
                <Input
                  id="country"
                  value={editForm.country}
                  onChange={(e) => setEditForm({ ...editForm, country: e.target.value })}
                  placeholder="e.g., United States"
                  data-testid="input-edit-country"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="state">State (US only)</Label>
                <Input
                  id="state"
                  value={editForm.state}
                  onChange={(e) => setEditForm({ ...editForm, state: e.target.value })}
                  placeholder="e.g., CA"
                  data-testid="input-edit-state"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="hqLocation">HQ Location</Label>
              <Input
                id="hqLocation"
                value={editForm.hqLocation}
                onChange={(e) => setEditForm({ ...editForm, hqLocation: e.target.value })}
                placeholder="e.g., San Francisco, CA"
                data-testid="input-edit-hq"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="type">Type</Label>
                <Select
                  value={editForm.type}
                  onValueChange={(value) => setEditForm({ ...editForm, type: value })}
                >
                  <SelectTrigger data-testid="select-edit-type">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Industry">Industry</SelectItem>
                    <SelectItem value="University/College">University/College</SelectItem>
                    <SelectItem value="Nonprofit">Nonprofit</SelectItem>
                    <SelectItem value="Government">Government</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="subtype">Subtype</Label>
                <Input
                  id="subtype"
                  value={editForm.subtype}
                  onChange={(e) => setEditForm({ ...editForm, subtype: e.target.value })}
                  placeholder="e.g., Technology, Healthcare"
                  data-testid="input-edit-subtype"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="employeeCount">Employee Count</Label>
                <Input
                  id="employeeCount"
                  type="number"
                  value={editForm.employeeCount}
                  onChange={(e) => setEditForm({ ...editForm, employeeCount: e.target.value })}
                  placeholder="e.g., 5000"
                  data-testid="input-edit-employees"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="foundingYear">Founding Year</Label>
                <Input
                  id="foundingYear"
                  type="number"
                  value={editForm.foundingYear}
                  onChange={(e) => setEditForm({ ...editForm, foundingYear: e.target.value })}
                  placeholder="e.g., 1998"
                  data-testid="input-edit-year"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="parentCompany">Parent Company</Label>
              <Input
                id="parentCompany"
                value={editForm.parentCompany}
                onChange={(e) => setEditForm({ ...editForm, parentCompany: e.target.value })}
                placeholder="Leave empty if independent"
                data-testid="input-edit-parent"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingOrg(null)}>
              Cancel
            </Button>
            <Button 
              onClick={handleSaveEdit} 
              disabled={updateMutation.isPending}
              data-testid="button-save-edit"
            >
              {updateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={bulkUpdateOpen} onOpenChange={(open) => {
        setBulkUpdateOpen(open);
        if (!open) {
          setBulkPreviewCount(null);
          setBulkOldValue("");
          setBulkNewValue("");
        }
      }}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle>Find & Replace</DialogTitle>
            <DialogDescription>
              Update a field value across all matching organizations at once.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="bulk-field">Field to Update</Label>
              <Select
                value={bulkField}
                onValueChange={(value) => {
                  setBulkField(value);
                  setBulkPreviewCount(null);
                }}
              >
                <SelectTrigger data-testid="select-bulk-field">
                  <SelectValue placeholder="Select field" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(bulkFieldLabels).map(([key, label]) => (
                    <SelectItem key={key} value={key}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="bulk-old-value">Find</Label>
              <div className="flex gap-2">
                <Input
                  id="bulk-old-value"
                  value={bulkOldValue}
                  onChange={(e) => {
                    setBulkOldValue(e.target.value);
                    setBulkPreviewCount(null);
                  }}
                  placeholder={`Current ${bulkFieldLabels[bulkField] || "field"} value`}
                  data-testid="input-bulk-old-value"
                />
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleBulkPreview}
                  disabled={!bulkOldValue.trim() || isPreviewingBulk}
                  data-testid="button-bulk-preview"
                >
                  {isPreviewingBulk ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                </Button>
              </div>
              {bulkPreviewCount !== null && (
                <p className="text-sm text-muted-foreground" data-testid="text-bulk-preview-count">
                  {bulkPreviewCount === 0 
                    ? "No organizations found with this value." 
                    : `${bulkPreviewCount} organization${bulkPreviewCount > 1 ? "s" : ""} will be updated.`}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label htmlFor="bulk-new-value">Replace with</Label>
              <Input
                id="bulk-new-value"
                value={bulkNewValue}
                onChange={(e) => setBulkNewValue(e.target.value)}
                placeholder={`New ${bulkFieldLabels[bulkField] || "field"} value`}
                data-testid="input-bulk-new-value"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBulkUpdateOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleBulkUpdate}
              disabled={
                !bulkOldValue.trim() ||
                !bulkNewValue.trim() ||
                bulkOldValue.trim() === bulkNewValue.trim() ||
                bulkPreviewCount === null ||
                bulkPreviewCount === 0 ||
                bulkUpdateMutation.isPending
              }
              data-testid="button-bulk-update-confirm"
            >
              {bulkUpdateMutation.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <Replace className="w-4 h-4 mr-2" />
                  Replace All
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
