"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { PaginationMeta } from "@/types/saas";

export function AdminOperationsView({
  resource,
  title,
  description,
  columns,
}: {
  resource: "interviews" | "resumes" | "evaluations" | "placements";
  title: string;
  description: string;
  columns: Array<{ key: string; label: string }>;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    async (targetPage = page, query = search) => {
      setLoading(true);
      try {
        const res = await saasService.listAdminOperations(resource, {
          search: query,
          page: targetPage,
        });
        setItems(res.items);
        setPagination(res.pagination);
      } catch (err) {
        toast.error(extractApiError(err, `Failed to load ${resource}.`).message);
      } finally {
        setLoading(false);
      }
    },
    [resource, page, search]
  );

  useEffect(() => {
    load(page, search);
  }, [load, page, search]);

  return (
    <AdminShell title={title} description={description}>
      <Card className="bg-slate-900/60">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base capitalize">{resource} Records</CardTitle>
          <div className="flex items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search by email or item..."
                className="h-8 pl-8 text-xs w-60"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="py-6 text-xs text-slate-400">Loading {resource}...</p>
          ) : items.length === 0 ? (
            <p className="py-6 text-xs text-slate-400">No matching {resource} found.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    {columns.map((c) => (
                      <th key={c.key} className="px-3 py-2 font-medium">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {items.map((row, idx) => (
                    <tr key={String(row.id || idx)} className="hover:bg-slate-950/50">
                      {columns.map((c) => {
                        const raw = row[c.key];
                        const val =
                          raw === null || raw === undefined || raw === ""
                            ? "—"
                            : c.key === "created_at"
                              ? new Date(String(raw)).toLocaleString()
                              : String(raw);
                        return (
                          <td key={c.key} className="px-3 py-2.5 text-slate-200">
                            {c.key === "status" || c.key === "processing_status" ? (
                              <Badge variant="secondary">{val}</Badge>
                            ) : (
                              val
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pagination && pagination.total_pages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>
                Page {pagination.page} of {pagination.total_pages} ({pagination.total_items} total)
              </span>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pagination.page >= pagination.total_pages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </AdminShell>
  );
}
