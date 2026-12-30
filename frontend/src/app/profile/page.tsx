"use client";

import React, { useEffect, useRef, useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, CheckCircle2, Loader2, Trash2, Upload } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import { ProtectedRoute } from "@/components/auth/protected-route";
import { AppShell } from "@/components/layout/app-shell";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { extractApiError } from "@/lib/api-client";
import { profileSchema, type ProfileFormValues } from "@/lib/validations/auth";
import { authService } from "@/services/auth.service";
import { saasService } from "@/services/saas.service";

function getInitials(name?: string): string {
  if (!name) return "IX";
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");
}

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [pwForm, setPwForm] = useState({
    current_password: "",
    new_password: "",
    confirm_new_password: "",
  });
  const [pwBusy, setPwBusy] = useState(false);
  const [delReason, setDelReason] = useState("");
  const [delBusy, setDelBusy] = useState(false);
  const [delRequests, setDelRequests] = useState<
    Array<{ id: string; status: string; reason: string; notes: string; created_at: string }>
  >([]);

  useEffect(() => {
    if (typeof saasService?.getDeletionRequestStatus === "function") {
      saasService
        .getDeletionRequestStatus()
        .then((res) => setDelRequests(res.requests || []))
        .catch(() => {});
    }
  }, []);

  async function handlePasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    setPwBusy(true);
    try {
      await saasService.changePassword(pwForm);
      setPwForm({ current_password: "", new_password: "", confirm_new_password: "" });
      toast.success("Password updated and prior refresh sessions revoked.");
    } catch (err) {
      toast.error(extractApiError(err, "Failed to update password.").message);
    } finally {
      setPwBusy(false);
    }
  }

  async function handleDeletionRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!delReason.trim()) {
      toast.error("Please enter a reason for your deletion request.");
      return;
    }
    setDelBusy(true);
    try {
      await saasService.requestAccountDeletion(delReason.trim());
      setDelReason("");
      const refreshed = await saasService.getDeletionRequestStatus();
      setDelRequests(refreshed.requests || []);
      toast.success("Account deletion request submitted for administrator review.");
    } catch (err) {
      toast.error(extractApiError(err, "Could not submit deletion request.").message);
    } finally {
      setDelBusy(false);
    }
  }

  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<ProfileFormValues>({
    resolver: zodResolver(profileSchema),
    defaultValues: {
      full_name: "",
      phone_number: "",
      education: "",
      current_role: "",
      bio: "",
    },
  });

  useEffect(() => {
    if (user) {
      reset({
        full_name: user.full_name || "",
        phone_number: user.profile?.phone_number || "",
        education: user.profile?.education || "",
        current_role: user.profile?.current_role || "",
        bio: user.profile?.bio || "",
      });
    }
  }, [user, reset]);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(file);
    setRemoveImage(false);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleRemoveAvatar() {
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setRemoveImage(true);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  async function onSubmit(values: ProfileFormValues) {
    setServerError(null);
    setSaveSuccess(false);

    try {
      const updatedUser = await authService.updateProfile({
        full_name: values.full_name,
        phone_number: values.phone_number,
        education: values.education,
        current_role: values.current_role,
        bio: values.bio,
        profile_image: selectedFile ?? undefined,
        remove_profile_image: removeImage,
      });

      setUser(updatedUser);
      setSelectedFile(null);
      setPreviewUrl(null);
      setRemoveImage(false);
      setSaveSuccess(true);
      toast.success("Profile updated successfully.");
    } catch (err) {
      const { message, fieldErrors } = extractApiError(
        err,
        "Unable to update profile. Please check your input."
      );
      setServerError(message);
      (["full_name", "phone_number", "education", "current_role", "bio"] as const).forEach(
        (field) => {
          if (fieldErrors[field]) {
            setError(field, { type: "server", message: fieldErrors[field] });
          }
        }
      );
      toast.error(message);
    }
  }

  const displayedAvatar = removeImage
    ? null
    : previewUrl || user?.profile?.profile_image || null;

  return (
    <ProtectedRoute>
      <AppShell>
        <div className="mx-auto max-w-3xl space-y-6">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-50 sm:text-3xl">
              Profile Settings
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Manage your personal details, education, current role, and candidate bio.
            </p>
          </div>

          <Card className="bg-slate-900/60">
            <CardHeader>
              <CardTitle>Candidate Information</CardTitle>
              <CardDescription>
                Changes are saved directly to your InterviewX AI account.
              </CardDescription>
            </CardHeader>

            <CardContent>
              <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-6">
                {serverError ? (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-200"
                  >
                    <AlertCircle
                      className="mt-0.5 h-4 w-4 shrink-0 text-red-400"
                      aria-hidden="true"
                    />
                    <span>{serverError}</span>
                  </div>
                ) : null}

                {saveSuccess && !serverError ? (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-200"
                  >
                    <CheckCircle2
                      className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400"
                      aria-hidden="true"
                    />
                    <span>Your profile has been saved.</span>
                  </div>
                ) : null}

                <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                  <Avatar className="h-16 w-16">
                    {displayedAvatar ? (
                      <AvatarImage src={displayedAvatar} alt={user?.full_name || "Profile avatar"} />
                    ) : null}
                    <AvatarFallback className="text-base">
                      {getInitials(user?.full_name)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleFileChange}
                        className="hidden"
                        id="profile_image_input"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload className="h-4 w-4" aria-hidden="true" />
                        Upload photo
                      </Button>
                      {displayedAvatar ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={handleRemoveAvatar}
                          className="text-slate-400 hover:text-red-300"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Remove
                        </Button>
                      ) : null}
                    </div>
                    <p className="text-xs text-slate-400">
                      Optional profile photo (PNG, JPG, or WebP up to 5 MB).
                    </p>
                  </div>
                </div>

                <Separator />

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-2">
                    <Label htmlFor="full_name">Full name</Label>
                    <Input
                      id="full_name"
                      type="text"
                      aria-invalid={Boolean(errors.full_name)}
                      {...register("full_name")}
                    />
                    {errors.full_name ? (
                      <p className="text-xs text-red-400" role="alert">
                        {errors.full_name.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="email">Email address</Label>
                    <Input
                      id="email"
                      type="email"
                      value={user?.email || ""}
                      disabled
                      readOnly
                    />
                    <p className="text-xs text-slate-500">
                      Email is your login identifier and cannot be changed here.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="current_role">Current role</Label>
                    <Input
                      id="current_role"
                      type="text"
                      placeholder="e.g. Software Engineer, CS Graduate"
                      aria-invalid={Boolean(errors.current_role)}
                      {...register("current_role")}
                    />
                    {errors.current_role ? (
                      <p className="text-xs text-red-400" role="alert">
                        {errors.current_role.message}
                      </p>
                    ) : null}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="phone_number">Phone number</Label>
                    <Input
                      id="phone_number"
                      type="tel"
                      placeholder="+1 (555) 234-5678"
                      aria-invalid={Boolean(errors.phone_number)}
                      {...register("phone_number")}
                    />
                    {errors.phone_number ? (
                      <p className="text-xs text-red-400" role="alert">
                        {errors.phone_number.message}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="education">Education</Label>
                  <Input
                    id="education"
                    type="text"
                    placeholder="e.g. B.Tech in Computer Science"
                    aria-invalid={Boolean(errors.education)}
                    {...register("education")}
                  />
                  {errors.education ? (
                    <p className="text-xs text-red-400" role="alert">
                      {errors.education.message}
                    </p>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="bio">Bio</Label>
                  <Textarea
                    id="bio"
                    rows={4}
                    placeholder="Share your technical focus, target companies, or interview goals..."
                    aria-invalid={Boolean(errors.bio)}
                    {...register("bio")}
                  />
                  {errors.bio ? (
                    <p className="text-xs text-red-400" role="alert">
                      {errors.bio.message}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center justify-end gap-3 pt-2">
                  <Button type="submit" disabled={isSubmitting}>
                    {isSubmitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        Saving changes...
                      </>
                    ) : (
                      "Save changes"
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card className="bg-slate-900/60">
              <CardHeader>
                <CardTitle>Change Password</CardTitle>
                <CardDescription>
                  Revokes existing refresh tokens on all other devices once updated.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handlePasswordUpdate} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="current_password">Current Password</Label>
                    <Input
                      id="current_password"
                      type="password"
                      required
                      value={pwForm.current_password}
                      onChange={(e) =>
                        setPwForm((p) => ({ ...p, current_password: e.target.value }))
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="new_password">New Password</Label>
                    <Input
                      id="new_password"
                      type="password"
                      required
                      value={pwForm.new_password}
                      onChange={(e) => setPwForm((p) => ({ ...p, new_password: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="confirm_new_password">Confirm New Password</Label>
                    <Input
                      id="confirm_new_password"
                      type="password"
                      required
                      value={pwForm.confirm_new_password}
                      onChange={(e) =>
                        setPwForm((p) => ({ ...p, confirm_new_password: e.target.value }))
                      }
                    />
                  </div>
                  <Button type="submit" disabled={pwBusy}>
                    {pwBusy ? "Updating..." : "Update Password"}
                  </Button>
                </form>
              </CardContent>
            </Card>

            <Card className="border-red-900/40 bg-slate-900/60">
              <CardHeader>
                <CardTitle>Privacy &amp; Account Deletion</CardTitle>
                <CardDescription>
                  Request formal account &amp; stored data removal reviewed by an administrator.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <form onSubmit={handleDeletionRequest} className="space-y-3">
                  <Label htmlFor="del_reason">Reason for deletion request</Label>
                  <Textarea
                    id="del_reason"
                    rows={3}
                    placeholder="Optional explanation for account closure..."
                    value={delReason}
                    onChange={(e) => setDelReason(e.target.value)}
                  />
                  <Button type="submit" variant="destructive" disabled={delBusy}>
                    {delBusy ? "Submitting..." : "Submit Deletion Request"}
                  </Button>
                </form>

                {delRequests.length > 0 ? (
                  <div className="space-y-2 border-t border-slate-800 pt-3">
                    <p className="text-xs font-medium uppercase text-slate-400">
                      Recent Deletion Requests
                    </p>
                    {delRequests.map((r) => (
                      <div
                        key={r.id}
                        className="rounded border border-slate-800 bg-slate-950/60 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold uppercase text-slate-200">{r.status}</span>
                          <span className="text-slate-400">
                            {new Date(r.created_at).toLocaleDateString()}
                          </span>
                        </div>
                        <p className="mt-1 text-slate-300">{r.reason}</p>
                        {r.notes ? <p className="mt-1 text-sky-400">Reviewer: {r.notes}</p> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </div>
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
