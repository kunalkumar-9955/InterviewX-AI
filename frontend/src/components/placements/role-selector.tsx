"use client";

import React from "react";

import { Badge } from "@/components/ui/badge";
import type { CompanyRole } from "@/types/placements";

interface RoleSelectorProps {
  roles: CompanyRole[];
  selectedRoleId: string;
  onChange: (roleId: string) => void;
}

export function RoleSelector({ roles, selectedRoleId, onChange }: RoleSelectorProps) {
  return (
    <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Job role selection">
      {roles.map((role) => {
        const selected = role.id === selectedRoleId;
        return (
          <button
            key={role.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(role.id)}
            className={`flex flex-col items-start gap-1.5 rounded-lg border p-3.5 text-left transition-colors ${
              selected
                ? "border-sky-500 bg-sky-500/10"
                : "border-border bg-muted/35 hover:border-sky-500/40"
            }`}
          >
            <div className="flex w-full items-start justify-between gap-2">
              <span className="text-sm font-semibold text-foreground">{role.title}</span>
              <Badge variant="outline" className="shrink-0 capitalize text-[10px]">
                {role.experience_level}
              </Badge>
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{role.description}</p>
          </button>
        );
      })}
    </div>
  );
}
