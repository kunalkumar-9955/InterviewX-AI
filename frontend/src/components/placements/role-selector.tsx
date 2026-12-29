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
                : "border-slate-800 bg-slate-950/60 hover:border-slate-700"
            }`}
          >
            <div className="flex w-full items-center justify-between gap-2">
              <span className="text-sm font-semibold text-slate-100">{role.title}</span>
              <Badge variant="outline" className="capitalize text-[10px]">
                {role.experience_level}
              </Badge>
            </div>
            <p className="text-xs text-slate-400">{role.description}</p>
          </button>
        );
      })}
    </div>
  );
}
