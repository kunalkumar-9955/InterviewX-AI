"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { AdminUserItem, UserRole } from "@/types/saas";

const ROLES: Array<{ value: UserRole; label: string; scope: string }> = [
  { value: "candidate", label: "Candidate", scope: "Resumes, Interviews, Evaluations, Placements, Billing" },
  { value: "moderator", label: "Moderator / Reviewer", scope: "Proctoring reviews, Appeals, Read-only Ops" },
  { value: "admin", label: "Admin", scope: "Overview, Users/Suspensions, Analytics, Audit Logs" },
  { value: "super_admin", label: "Super Admin", scope: "Full RBAC, Plan Edits, Backups, Settings" },
  { value: "institution_admin", label: "Institution Admin", scope: "Future-ready Cohort Scope" },
];

export default function AdminRolesPage() {
  const { user: currentUser } = useAuth();
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const isSuperAdmin = currentUser?.role === "super_admin";

  async function load() {
    try {
      const res = await saasService.listAdminUsers({ page: 1 });
      setUsers(res.users);
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load roles.").message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleRoleChange(targetId: string, role: UserRole) {
    setBusyId(targetId);
    try {
      await saasService.updateUserRole(targetId, role);
      toast.success(`Role updated to ${role}.`);
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Role update rejected.").message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <AdminShell
      title="Role-Based Access Control (RBAC)"
      description="Centralized permission matrix and Super Admin role assignment with strict self-modification guards."
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ROLES.map((r) => (
          <Card key={r.value} className="bg-slate-900/60">
            <CardHeader className="pb-1">
              <CardTitle className="text-sm">{r.label}</CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-slate-400">{r.scope}</CardContent>
          </Card>
        ))}
      </div>

      <Card className="bg-slate-900/60">
        <CardHeader>
          <CardTitle className="text-base">Assign User Roles</CardTitle>
          <CardDescription>
            {isSuperAdmin
              ? "Self-role modification is blocked. All changes write immutable audit log entries."
              : "Read-only view: Super Admin privileges are required to modify RBAC roles."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2">Current Role</th>
                  <th className="px-3 py-2">Reassign Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {users.map((u) => {
                  const isSelf = u.id === currentUser?.id;
                  return (
                    <tr key={u.id}>
                      <td className="px-3 py-2.5">
                        <span className="font-medium text-slate-100">{u.full_name}</span>
                        <span className="ml-2 text-slate-400">{u.email}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="secondary">{u.role}</Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          aria-label={`Role for ${u.email}`}
                          disabled={!isSuperAdmin || isSelf || busyId === u.id}
                          value={u.role}
                          onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                          className="h-8 rounded-md border border-slate-700 bg-slate-950 px-2 text-xs text-slate-200 disabled:opacity-50"
                        >
                          {ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                        {isSelf ? (
                          <span className="ml-2 text-[11px] text-slate-500">Current session</span>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </AdminShell>
  );
}
