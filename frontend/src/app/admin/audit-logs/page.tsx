"use client";

import { useCallback, useEffect, useState } from "react";
import { Database, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { AdminShell } from "@/components/admin/admin-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { saasService } from "@/services/saas.service";
import type { DatabaseBackupRecordItem, PlatformAuditLogItem } from "@/types/saas";

export default function AdminAuditLogsAndBackupsPage() {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === "super_admin";
  const [audits, setAudits] = useState<PlatformAuditLogItem[]>([]);
  const [backups, setBackups] = useState<DatabaseBackupRecordItem[]>([]);
  const [orphanInfo, setOrphanInfo] = useState<{ orphan_count: number; sample: string[] } | null>(
    null
  );
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const aRes = await saasService.listAuditLogs({ search });
      setAudits(aRes.logs);
      if (isSuperAdmin) {
        const bRes = await saasService.listBackups();
        setBackups(bRes.backups);
        setOrphanInfo(bRes.orphan_files);
      }
    } catch (err) {
      toast.error(extractApiError(err, "Failed to load audit logs.").message);
    }
  }, [search, isSuperAdmin]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleCreateBackup() {
    setBusy(true);
    try {
      await saasService.createBackup("Triggered via Super Admin Console");
      toast.success("PostgreSQL custom dump created & SHA-256 hashed.");
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Backup failed.").message);
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyBackup(id: string) {
    setBusy(true);
    try {
      await saasService.verifyBackup(id, false);
      toast.success("Backup SHA-256 checksum & pg_restore TOC verified.");
      await load();
    } catch (err) {
      toast.error(extractApiError(err, "Verification failed.").message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AdminShell
      title="Audit Logs & PostgreSQL Backups"
      description="Immutable sensitive operation trail and real pg_dump / pg_restore verification console."
    >
      {isSuperAdmin ? (
        <Card className="bg-slate-900/60">
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Database className="h-4 w-4 text-sky-400" />
                Database Backup &amp; Restore Verification
              </CardTitle>
              <CardDescription>
                Orphan uploaded files detected: {orphanInfo?.orphan_count ?? 0}
              </CardDescription>
            </div>
            <Button size="sm" disabled={busy} onClick={handleCreateBackup}>
              Create pg_dump Backup
            </Button>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {backups.length === 0 ? (
              <p className="text-slate-400">No backups recorded yet.</p>
            ) : (
              backups.map((b) => (
                <div
                  key={b.id}
                  className="flex flex-col gap-2 rounded border border-slate-800 bg-slate-950/60 p-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <p className="font-medium text-slate-100">
                      {b.file_name} · {(b.file_size_bytes / 1024).toFixed(1)} KB
                    </p>
                    <p className="text-slate-400">SHA-256: {b.checksum_sha256.slice(0, 24)}...</p>
                    <p className="text-slate-300 mt-0.5">{b.verification_notes}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={b.status === "verified" ? "success" : "secondary"}>
                      {b.status}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => handleVerifyBackup(b.id)}
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verify Archive
                    </Button>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card className="bg-slate-900/60">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <CardTitle className="text-base">Platform Audit Trail</CardTitle>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter action or actor email..."
            className="h-8 w-64 text-xs"
          />
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {audits.length === 0 ? (
            <p className="text-slate-400">No audit entries matching query.</p>
          ) : (
            audits.map((a) => (
              <div
                key={a.id}
                className="flex flex-col gap-1 rounded border border-slate-800 bg-slate-950/60 px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <span className="font-semibold text-sky-300">{a.action}</span>
                  <span className="ml-2 text-slate-300">by {a.actor_email || "system"}</span>
                  <span className="ml-2 text-slate-400">
                    ({a.target_type} {a.target_id ? `#${a.target_id.slice(0, 8)}` : ""})
                  </span>
                </div>
                <span className="text-slate-400">
                  {new Date(a.created_at).toLocaleString()}
                </span>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </AdminShell>
  );
}
