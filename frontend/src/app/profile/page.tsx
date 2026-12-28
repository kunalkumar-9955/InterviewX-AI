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
        </div>
      </AppShell>
    </ProtectedRoute>
  );
}
