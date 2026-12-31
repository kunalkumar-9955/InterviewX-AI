"use client";

import React, { useEffect, useState } from "react";
import { AlertCircle, CheckCircle2, Edit3, Loader2, Plus, Save, Trash2, X } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { extractApiError } from "@/lib/api-client";
import type {
  ExtractedResumeProfile,
  ResumeEducationItem,
  ResumeExperienceItem,
  ResumeProjectItem,
  UpdateExtractedProfilePayload,
} from "@/types/resume";

interface ExtractedProfileEditorProps {
  profile: ExtractedResumeProfile;
  onSave: (payload: UpdateExtractedProfilePayload) => Promise<ExtractedResumeProfile>;
}

function splitCommaList(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitLineList(value: string): string[] {
  return value
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function ExtractedProfileEditor({ profile, onSave }: ExtractedProfileEditorProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [location, setLocation] = useState("");

  const [programmingLanguages, setProgrammingLanguages] = useState("");
  const [frameworks, setFrameworks] = useState("");
  const [databases, setDatabases] = useState("");
  const [tools, setTools] = useState("");
  const [technicalSkills, setTechnicalSkills] = useState("");
  const [softSkills, setSoftSkills] = useState("");

  const [education, setEducation] = useState<ResumeEducationItem[]>([]);
  const [experience, setExperience] = useState<ResumeExperienceItem[]>([]);
  const [projects, setProjects] = useState<ResumeProjectItem[]>([]);

  const [achievementsText, setAchievementsText] = useState("");
  const [publicationsText, setPublicationsText] = useState("");
  const [extracurricularText, setExtracurricularText] = useState("");

  useEffect(() => {
    setFullName(profile.personal_info?.full_name || "");
    setEmail(profile.personal_info?.email || "");
    setPhone(profile.personal_info?.phone || "");
    setLocation(profile.personal_info?.location || "");

    setProgrammingLanguages((profile.skills?.programming_languages || []).join(", "));
    setFrameworks((profile.skills?.frameworks || []).join(", "));
    setDatabases((profile.skills?.databases || []).join(", "));
    setTools((profile.skills?.tools || []).join(", "));
    setTechnicalSkills((profile.skills?.technical_skills || []).join(", "));
    setSoftSkills((profile.skills?.soft_skills || []).join(", "));

    setEducation(profile.education || []);
    setExperience(profile.experience || []);
    setProjects(profile.projects || []);

    setAchievementsText((profile.additional_sections?.achievements || []).join("\n"));
    setPublicationsText((profile.additional_sections?.publications || []).join("\n"));
    setExtracurricularText(
      (profile.additional_sections?.extracurricular_activities || []).join("\n")
    );
  }, [profile]);

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);
    setSavedNotice(false);
    setIsSaving(true);

    const payload: UpdateExtractedProfilePayload = {
      personal_info: {
        full_name: fullName.trim() || null,
        email: email.trim() || null,
        phone: phone.trim() || null,
        location: location.trim() || null,
      },
      skills: {
        programming_languages: splitCommaList(programmingLanguages),
        frameworks: splitCommaList(frameworks),
        databases: splitCommaList(databases),
        tools: splitCommaList(tools),
        technical_skills: splitCommaList(technicalSkills),
        soft_skills: splitCommaList(softSkills),
      },
      education,
      experience,
      projects,
      additional_sections: {
        internships: profile.additional_sections?.internships || [],
        achievements: splitLineList(achievementsText),
        publications: splitLineList(publicationsText),
        extracurricular_activities: splitLineList(extracurricularText),
      },
    };

    try {
      await onSave(payload);
      setIsEditing(false);
      setSavedNotice(true);
    } catch (err) {
      const { message } = extractApiError(err, "Unable to save extracted profile changes.");
      setErrorMessage(message);
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>Extracted Candidate Profile</CardTitle>
            <Badge variant="outline">Extracted Facts</Badge>
            {profile.is_user_edited ? <Badge variant="default">Edited by you</Badge> : null}
          </div>
          <CardDescription className="mt-1">
            Structured details parsed directly from your resume. Missing items remain blank rather
            than assumed.
          </CardDescription>
        </div>
        {!isEditing ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setIsEditing(true)}>
            <Edit3 className="h-4 w-4" aria-hidden="true" />
            Edit Extracted Profile
          </Button>
        ) : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setIsEditing(false);
              setErrorMessage(null);
            }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
            Cancel
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-6">
        {errorMessage ? (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400" aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {savedNotice && !isEditing ? (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <span>Extracted profile changes saved to PostgreSQL.</span>
          </div>
        ) : null}

        {isEditing ? (
          <form onSubmit={handleSave} className="space-y-6">
            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-foreground">Personal Information</h4>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ep-full-name">Full name</Label>
                  <Input
                    id="ep-full-name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Not found"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-email">Email</Label>
                  <Input
                    id="ep-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Not found"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-phone">Phone</Label>
                  <Input
                    id="ep-phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Not found"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-location">Location</Label>
                  <Input
                    id="ep-location"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Not found"
                  />
                </div>
              </div>
            </div>

            <Separator />

            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-slate-200">
                Skills <span className="text-xs font-normal text-slate-400">(comma-separated)</span>
              </h4>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="ep-langs">Programming languages</Label>
                  <Input
                    id="ep-langs"
                    value={programmingLanguages}
                    onChange={(e) => setProgrammingLanguages(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-frameworks">Frameworks</Label>
                  <Input
                    id="ep-frameworks"
                    value={frameworks}
                    onChange={(e) => setFrameworks(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-databases">Databases</Label>
                  <Input
                    id="ep-databases"
                    value={databases}
                    onChange={(e) => setDatabases(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-tools">Tools</Label>
                  <Input
                    id="ep-tools"
                    value={tools}
                    onChange={(e) => setTools(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-tech">Technical skills</Label>
                  <Input
                    id="ep-tech"
                    value={technicalSkills}
                    onChange={(e) => setTechnicalSkills(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="ep-soft">Soft skills</Label>
                  <Input
                    id="ep-soft"
                    value={softSkills}
                    onChange={(e) => setSoftSkills(e.target.value)}
                  />
                </div>
              </div>
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">Education</h4>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setEducation((prev) => [
                      ...prev,
                      {
                        institution: "",
                        degree: "",
                        field_of_study: "",
                        start_year: "",
                        end_year: "",
                        grade: "",
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Education
                </Button>
              </div>
              {education.map((item, idx) => (
                <div
                  key={idx}
                  className="grid gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 sm:grid-cols-3"
                >
                  <Input
                    aria-label={`Institution ${idx + 1}`}
                    placeholder="Institution"
                    value={item.institution || ""}
                    onChange={(e) =>
                      setEducation((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, institution: e.target.value || null } : row
                        )
                      )
                    }
                  />
                  <Input
                    aria-label={`Degree ${idx + 1}`}
                    placeholder="Degree"
                    value={item.degree || ""}
                    onChange={(e) =>
                      setEducation((prev) =>
                        prev.map((row, i) =>
                          i === idx ? { ...row, degree: e.target.value || null } : row
                        )
                      )
                    }
                  />
                  <div className="flex gap-2">
                    <Input
                      aria-label={`Grade ${idx + 1}`}
                      placeholder="GPA / Grade"
                      value={item.grade || ""}
                      onChange={(e) =>
                        setEducation((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, grade: e.target.value || null } : row
                          )
                        )
                      }
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remove education ${idx + 1}`}
                      onClick={() => setEducation((prev) => prev.filter((_, i) => i !== idx))}
                    >
                      <Trash2 className="h-4 w-4 text-slate-400" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <Separator />

            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-semibold text-slate-200">Work Experience</h4>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setExperience((prev) => [
                      ...prev,
                      {
                        company: "",
                        job_title: "",
                        duration: "",
                        responsibilities: [],
                        achievements: [],
                      },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add Experience
                </Button>
              </div>
              {experience.map((item, idx) => (
                <div
                  key={idx}
                  className="space-y-2 rounded-lg border border-slate-800 bg-slate-950/60 p-3"
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Input
                      aria-label={`Job title ${idx + 1}`}
                      placeholder="Job title"
                      value={item.job_title || ""}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, job_title: e.target.value || null } : row
                          )
                        )
                      }
                    />
                    <Input
                      aria-label={`Company ${idx + 1}`}
                      placeholder="Company"
                      value={item.company || ""}
                      onChange={(e) =>
                        setExperience((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, company: e.target.value || null } : row
                          )
                        )
                      }
                    />
                    <div className="flex gap-2">
                      <Input
                        aria-label={`Duration ${idx + 1}`}
                        placeholder="Duration"
                        value={item.duration || ""}
                        onChange={(e) =>
                          setExperience((prev) =>
                            prev.map((row, i) =>
                              i === idx ? { ...row, duration: e.target.value || null } : row
                            )
                          )
                        }
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove experience ${idx + 1}`}
                        onClick={() => setExperience((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-4 w-4 text-slate-400" />
                      </Button>
                    </div>
                  </div>
                  <Textarea
                    aria-label={`Responsibilities ${idx + 1}`}
                    rows={2}
                    placeholder="Responsibilities (one per line)"
                    value={(item.responsibilities || []).join("\n")}
                    onChange={(e) =>
                      setExperience((prev) =>
                        prev.map((row, i) =>
                          i === idx
                            ? { ...row, responsibilities: splitLineList(e.target.value) }
                            : row
                        )
                      )
                    }
                  />
                </div>
              ))}
            </div>

            <Separator />

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="ep-achievements">Achievements (one per line)</Label>
                <Textarea
                  id="ep-achievements"
                  rows={3}
                  value={achievementsText}
                  onChange={(e) => setAchievementsText(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-publications">Publications (one per line)</Label>
                <Textarea
                  id="ep-publications"
                  rows={3}
                  value={publicationsText}
                  onChange={(e) => setPublicationsText(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="ep-extracurricular">Extracurriculars (one per line)</Label>
                <Textarea
                  id="ep-extracurricular"
                  rows={3}
                  value={extracurricularText}
                  onChange={(e) => setExtracurricularText(e.target.value)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button type="submit" disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" aria-hidden="true" />
                    Save Extracted Profile
                  </>
                )}
              </Button>
            </div>
          </form>
        ) : (
          <div className="space-y-6">
            <div>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Personal Information
              </h4>
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  ["Full Name", profile.personal_info?.full_name],
                  ["Email", profile.personal_info?.email],
                  ["Phone", profile.personal_info?.phone],
                  ["Location", profile.personal_info?.location],
                ].map(([label, val]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border bg-muted/35 p-3"
                  >
                    <p className="text-xs text-muted-foreground">{label}</p>
                    <p className="mt-0.5 truncate text-sm font-medium text-foreground">
                      {val || <span className="text-muted-foreground/70">Not detected</span>}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            <div>
              <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Skills
              </h4>
              <div className="grid gap-3 sm:grid-cols-2">
                {(
                  [
                    ["Programming Languages", profile.skills?.programming_languages],
                    ["Frameworks", profile.skills?.frameworks],
                    ["Databases", profile.skills?.databases],
                    ["Tools", profile.skills?.tools],
                    ["Technical Skills", profile.skills?.technical_skills],
                    ["Soft Skills", profile.skills?.soft_skills],
                  ] as const
                ).map(([label, items]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border bg-muted/35 p-3.5"
                  >
                    <p className="mb-2 text-xs font-medium text-muted-foreground">{label}</p>
                    {items && items.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {items.map((item) => (
                          <Badge key={item} variant="secondary">
                            {item}
                          </Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-muted-foreground/70">None listed</p>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <Separator />

            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Education
                </h4>
                {profile.education && profile.education.length > 0 ? (
                  <div className="space-y-3">
                    {profile.education.map((edu, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-border bg-muted/35 p-3.5"
                      >
                        <p className="text-sm font-medium text-foreground">
                          {edu.degree || "Degree not specified"}
                          {edu.field_of_study ? ` in ${edu.field_of_study}` : ""}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {edu.institution || "Institution not specified"}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground/80">
                          {[
                            edu.start_year && edu.end_year
                              ? `${edu.start_year} – ${edu.end_year}`
                              : edu.end_year,
                            edu.grade ? `Grade: ${edu.grade}` : null,
                          ]
                            .filter(Boolean)
                            .join(" • ") || "Dates/grade not specified"}
                        </p>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No education entries detected.</p>
                )}
              </div>

              <div>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Experience
                </h4>
                {profile.experience && profile.experience.length > 0 ? (
                  <div className="space-y-3">
                    {profile.experience.map((exp, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-border bg-muted/35 p-3.5"
                      >
                        <p className="text-sm font-medium text-foreground">
                          {exp.job_title || "Role not specified"}
                          {exp.company ? ` • ${exp.company}` : ""}
                        </p>
                        {exp.duration ? (
                          <p className="text-xs text-muted-foreground">{exp.duration}</p>
                        ) : null}
                        {exp.responsibilities && exp.responsibilities.length > 0 ? (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-foreground/85">
                            {exp.responsibilities.map((r, rIdx) => (
                              <li key={rIdx}>{r}</li>
                            ))}
                          </ul>
                        ) : null}
                        {exp.achievements && exp.achievements.length > 0 ? (
                          <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-emerald-700 dark:text-emerald-300">
                            {exp.achievements.map((a, aIdx) => (
                              <li key={aIdx}>{a}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No work experience entries detected.</p>
                )}
              </div>
            </div>

            <Separator />

            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Projects
                </h4>
                {profile.projects && profile.projects.length > 0 ? (
                  <div className="space-y-3">
                    {profile.projects.map((proj, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg border border-border bg-muted/35 p-3.5"
                      >
                        <p className="text-sm font-medium text-foreground">
                          {proj.project_name || "Untitled Project"}
                        </p>
                        {proj.description ? (
                          <p className="mt-1 text-xs text-foreground/85">{proj.description}</p>
                        ) : null}
                        {proj.technologies && proj.technologies.length > 0 ? (
                          <div className="mt-2 flex flex-wrap gap-1">
                            {proj.technologies.map((t) => (
                              <Badge key={t} variant="outline" className="text-[11px]">
                                {t}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No projects detected.</p>
                )}
              </div>

              <div>
                <h4 className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Certifications &amp; Additional Sections
                </h4>
                <div className="space-y-3">
                  {profile.certifications && profile.certifications.length > 0 ? (
                    <div className="rounded-lg border border-border bg-muted/35 p-3.5">
                      <p className="mb-1.5 text-xs font-medium text-muted-foreground">Certifications</p>
                      <ul className="space-y-1 text-xs text-foreground">
                        {profile.certifications.map((cert, idx) => (
                          <li key={idx}>
                            {cert.name}
                            {cert.issuing_organization ? ` — ${cert.issuing_organization}` : ""}
                            {cert.date ? ` (${cert.date})` : ""}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">No certifications detected.</p>
                  )}

                  {(
                    [
                      ["Achievements", profile.additional_sections?.achievements],
                      ["Publications", profile.additional_sections?.publications],
                      [
                        "Extracurricular Activities",
                        profile.additional_sections?.extracurricular_activities,
                      ],
                    ] as const
                  ).map(([label, items]) =>
                    items && items.length > 0 ? (
                      <div
                        key={label}
                        className="rounded-lg border border-border bg-muted/35 p-3.5"
                      >
                        <p className="mb-1.5 text-xs font-medium text-muted-foreground">{label}</p>
                        <ul className="list-disc space-y-1 pl-4 text-xs text-foreground/85">
                          {items.map((entry, idx) => (
                            <li key={idx}>{entry}</li>
                          ))}
                        </ul>
                      </div>
                    ) : null
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
