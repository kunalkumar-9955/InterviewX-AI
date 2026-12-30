"use client";

import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { AdminUserItem, PaginationMeta } from "@/types/saas";

interface AdminUserDetailData {
  user?: { full_name?: string; email?: string };
  profile?: { education?: string; current_role?: string };
  entitlement?: { plan?: { name?: string } };
  activity?: {
    interviews_count?: number;
    resumes_count?: number;
    evaluations_count?: number;
    placements_count?: number;
    ai_requests_count?: number;
  };
}

interface DeletionReqItem {
  id: string;
  user_email: string;
  status: string;
  reason: string;
}

export default function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selectedDetail, setSelectedDetail] = useState<AdminUserDetailData | null>(null);
  const [delRequests, setDelRequests] = useState<DeletionReqItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [userRes, delRes] = await Promise.all([
        saasService.listAdminUsers({ search, role: roleFilter, status: statusFilter, page }),
        saasService.listDeletionRequests(),
      ]);
      setUsers(userRes.users);
      setPagination(userRes.pagination);
      setDelRequests(delRes.requests);
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load users.").message);
    }
  }, [search, roleFilter, statusFilter, page]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSuspendToggle(u: AdminUserItem) {
    const action = u.is_active ? "suspend" : "reactivate";
    setBusyId(u.id);
    try {
      await saasService.updateUserStatus(
        u.id,
        action,
        action === "suspend" ? "Suspended by administrator" : ""
      );
      toast.success(
        action === "suspend"
          ? `Suspended ${u.email} and revoked active refresh tokens.`
          : `Reactivated ${u.email}.`
      );
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Could not update user status.").message);
    } finally {
      setBusyId(null);
    }
  }

  async function handleInspect(userId: string) {
    try {
      const detail = await saasService.getAdminUserDetail(userId);
      setSelectedDetail(detail);
    } catch (err) {
      toast.error(extractApiError(err, "Failed to inspect user detail.").message);
    }
  }

  async function handleResolveDeletion(reqId: string, status: "approved" | "rejected") {
    setBusyId(reqId);
    try {
      await saasService.resolveDeletionRequest(reqId, status, `Marked ${status} by admin`);
      toast.success(`Deletion request ${status}.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Failed to resolve deletion request.").message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell
      title="User Administration"
      description="Search candidates & admins, inspect quotas/activity, suspend compromised accounts, and process deletion requests."
    >
      <Card className="bg-slate-900/60">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Registered Accounts</CardTitle>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => {
                  setPage(1);
                  setSearch(e.target.value);
                }}
                placeholder="Search name or email..."
                className="h-8 pl-8 text-xs w-52"
              />
            </div>
            <select
              aria-label="Filter by role"
              value={roleFilter}
              onChange={(e) => {
                setPage(1);
                setRoleFilter(e.target.value);
              }}
              className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
            >
              <option value="">All Roles</option>
              <option value="candidate">Candidate</option>
              <option value="moderator">Moderator</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setPage(1);
                setStatusFilter(e.target.value);
              }}
              className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200"
            >
              <option value="">All Status</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-3 py-2">User</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Plan</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => {
                  const isSelf = currentUser?.id === u.id;
                  return (
                    <tr key={u.id} className="hover:bg-slate-950/50">
                      <td className="px-3 py-2.5">
                        <p className="font-medium text-slate-100">{u.full_name}</p>
                        <p className="text-slate-400">{u.email}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="secondary">{u.role}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-slate-300">{u.plan_name || "Free"}</td>
                      <td className="px-3 py-2.5">
                        <Badge variant={u.is_active ? "success" : "destructive"}>
                          {u.is_active ? "Active" : "Suspended"}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5 text-right space-x-2">
                        <Button size="sm" variant="outline" onClick={() => handleInspect(u.id)}>
                          Inspect
                        </Button>
                        <Button
                          size="sm"
                          variant={u.is_active ? "destructive" : "default"}
                          disabled={isSelf || busyId === u.id}
                          onClick={() => handleSuspendToggle(u)}
                        >
                          {u.is_active ? "Suspend" : "Reactivate"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {pagination && pagination.total_pages > 1 ? (
            <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
              <span>
                Page {pagination.page} of {pagination.total_pages}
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

      {selectedDetail ? (
        <Card className="border-sky-800/60 bg-slate-900/70">
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle className="text-base">{selectedDetail.user?.full_name}</CardTitle>
              <CardDescription>{selectedDetail.user?.email}</CardDescription>
            </div>
            <Button size="sm" variant="ghost" onClick={() => setSelectedDetail(null)}>
              Close
            </Button>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-xs text-slate-300">
            <div className="space-y-1">
              <p>Education: {selectedDetail.profile?.education || "—"}</p>
              <p>Current Role: {selectedDetail.profile?.current_role || "—"}</p>
              <p>Plan: {selectedDetail.entitlement?.plan?.name}</p>
            </div>
            <div className="space-y-1">
              <p>Interviews: {selectedDetail.activity?.interviews_count ?? 0}</p>
              <p>Resumes: {selectedDetail.activity?.resumes_count ?? 0}</p>
              <p>Evaluations: {selectedDetail.activity?.evaluations_count ?? 0}</p>
              <p>Placements: {selectedDetail.activity?.placements_count ?? 0}</p>
              <p>AI Requests: {selectedDetail.activity?.ai_requests_count ?? 0}</p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card className="bg-slate-900/60">
        <CardHeader>
          <CardTitle className="text-base">Account Deletion Queue</CardTitle>
          <CardDescription>Review and process candidate data removal requests.</CardDescription>
        </CardHeader>
        <CardContent>
          {delRequests.length === 0 ? (
            <p className="text-xs text-slate-400">No deletion requests pending or historical.</p>
          ) : (
            <div className="space-y-2">
              {delRequests.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-2 rounded border border-slate-800 bg-slate-950/60 p-3 text-xs sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-slate-100">
                      {r.user_email} · <Badge variant="secondary">{r.status}</Badge>
                    </p>
                    <p className="text-slate-400 mt-1">{r.reason}</p>
                  </div>
                  {r.status === "pending" ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busyId === r.id}
                        onClick={() => handleResolveDeletion(r.id, "approved")}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === r.id}
                        onClick={() => handleResolveDeletion(r.id, "rejected")}
                      >
                        Reject
                      </Button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </AdminShell>
  );
}
