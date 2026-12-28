import re
from typing import Any

EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
PHONE_RE = re.compile(
    r"(?<!\d)(?:\+\d{1,3}[\s.-]?)?(?:\(?\d{3}\)?[\s.-]?)\d{3}[\s.-]?\d{4}(?!\d)"
)
URL_RE = re.compile(r"https?://\S+|www\.\S+|linkedin\.com/\S+|github\.com/\S+", re.I)
YEAR_RANGE_RE = re.compile(
    r"\b((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|(?:19|20)\d{2})\s*(?:-|–|—|to)\s*(Present|Current|Now|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|(?:19|20)\d{2})\b",
    re.I,
)
SINGLE_YEAR_RE = re.compile(r"\b(19\d{2}|20\d{2})\b")
GPA_RE = re.compile(
    r"\b(?:CGPA|GPA)\s*:?\s*(\d+(?:\.\d+)?(?:\s*/\s*\d+(?:\.\d+)?)?)|(\d+(?:\.\d+)?\s*/\s*(?:4\.0|4|10\.0|10))\b",
    re.I,
)

SECTION_ALIASES: dict[str, str] = {
    "summary": "summary",
    "professional summary": "summary",
    "profile": "summary",
    "objective": "summary",
    "about me": "summary",
    "education": "education",
    "academic background": "education",
    "qualifications": "education",
    "skills": "skills",
    "technical skills": "skills",
    "core competencies": "skills",
    "technologies": "skills",
    "experience": "experience",
    "work experience": "experience",
    "professional experience": "experience",
    "employment": "experience",
    "employment history": "experience",
    "work history": "experience",
    "internships": "internships",
    "internship experience": "internships",
    "projects": "projects",
    "key projects": "projects",
    "personal projects": "projects",
    "academic projects": "projects",
    "certifications": "certifications",
    "certificates": "certifications",
    "licenses & certifications": "certifications",
    "licenses and certifications": "certifications",
    "achievements": "achievements",
    "awards": "achievements",
    "honors & awards": "achievements",
    "honors and awards": "achievements",
    "publications": "publications",
    "research publications": "publications",
    "extracurricular": "extracurricular",
    "extracurricular activities": "extracurricular",
    "activities": "extracurricular",
    "leadership": "extracurricular",
    "volunteering": "extracurricular",
}

PROGRAMMING_LANGUAGES = {
    "python", "javascript", "typescript", "java", "c++", "c#", "c", "go", "golang",
    "rust", "ruby", "php", "swift", "kotlin", "scala", "r", "sql", "bash", "shell",
    "html", "css", "dart",
}

FRAMEWORKS = {
    "django", "django rest framework", "drf", "fastapi", "flask", "next.js", "nextjs",
    "react", "react.js", "vue", "vue.js", "angular", "node.js", "nodejs", "express",
    "spring", "spring boot", "tailwind", "tailwind css", "bootstrap", "graphql",
    "pytorch", "tensorflow", "scikit-learn", "pandas", "numpy", "langchain",
}

DATABASES = {
    "postgresql", "postgres", "mysql", "sqlite", "mongodb", "redis", "dynamodb",
    "elasticsearch", "cassandra", "oracle", "sql server", "mariadb", "supabase",
    "firebase",
}

TOOLS = {
    "git", "github", "gitlab", "docker", "kubernetes", "aws", "azure", "gcp",
    "google cloud", "linux", "nginx", "ci/cd", "github actions", "jenkins",
    "terraform", "ansible", "pytest", "vitest", "playwright", "jest", "jira",
    "postman", "vs code", "celery", "rabbitmq", "kafka",
}

SOFT_SKILLS = {
    "communication", "leadership", "teamwork", "collaboration", "problem solving",
    "problem-solving", "critical thinking", "time management", "mentoring",
    "adaptability", "agile", "scrum", "stakeholder management",
}

DEGREE_KEYWORDS = re.compile(
    r"\b(?:B\.?Tech|B\.?E\.?|B\.?S\.?|B\.?Sc\.?|B\.?A\.?|M\.?Tech|M\.?S\.?|M\.?Sc\.?|M\.?A\.?|MBA|Ph\.?D\.?|Bachelor(?:'s)?|Master(?:'s)?|Associate(?:'s)?|Diploma)\b",
    re.I,
)
INSTITUTION_KEYWORDS = re.compile(
    r"\b(?:University|Institute|College|School|Academy|Polytechnic)\b", re.I
)
BULLET_PREFIX_RE = re.compile(r"^(?:[\u2022\u25cf\u25aa\-\*\+]+|\d+\.)\s+")


def _normalize_heading(line: str) -> str | None:
    cleaned = re.sub(r"[:\-–—_|\[\]]+$", "", line).strip().lower()
    cleaned = re.sub(r"\s+", " ", cleaned)
    return SECTION_ALIASES.get(cleaned)


def _split_sections(text: str) -> tuple[list[str], dict[str, list[str]]]:
    lines = [line.strip() for line in text.split("\n")]
    header_lines: list[str] = []
    sections: dict[str, list[str]] = {}
    current_section: str | None = None

    for line in lines:
        if not line:
            if current_section is not None and sections[current_section] and sections[current_section][-1] != "":
                sections[current_section].append("")
            continue
        heading = _normalize_heading(line)
        if heading:
            current_section = heading
            sections.setdefault(current_section, [])
            continue
        if current_section is None:
            header_lines.append(line)
        else:
            sections[current_section].append(line)

    return header_lines, sections


def _extract_personal_info(header_lines: list[str], full_text: str) -> dict[str, str | None]:
    header_text = "\n".join(header_lines)
    email_match = EMAIL_RE.search(header_text) or EMAIL_RE.search(full_text)
    email = email_match.group(0).lower() if email_match else None

    phone_match = PHONE_RE.search(header_text) or PHONE_RE.search(full_text[:1200])
    phone = phone_match.group(0).strip() if phone_match else None

    location: str | None = None
    for line in header_lines:
        labeled = re.match(r"^(?:Location|Address|City)\s*:\s*(.+)$", line, re.I)
        if labeled:
            location = labeled.group(1).strip()
            break
    if not location:
        loc_pattern = re.compile(
            r"\b([A-Z][a-zA-Z.\s]{1,25},\s*(?:[A-Z]{2}|[A-Z][a-zA-Z\s]{2,25}))\b"
        )
        for line in header_lines[:6]:
            cleaned_line = EMAIL_RE.sub("", URL_RE.sub("", PHONE_RE.sub("", line))).strip(" |,-•")
            for candidate in [part.strip() for part in cleaned_line.split("|")]:
                m = loc_pattern.search(candidate)
                if m and "@" not in m.group(1) and not re.search(r"\d", m.group(1)):
                    location = m.group(1).strip()
                    break
            if location:
                break

    full_name: str | None = None
    for line in header_lines[:5]:
        labeled = re.match(r"^(?:Name|Full Name)\s*:\s*(.+)$", line, re.I)
        if labeled:
            full_name = labeled.group(1).strip()
            break
    if not full_name:
        for line in header_lines[:5]:
            if any(token in line.lower() for token in ("resume", "curriculum vitae", "cv")):
                continue
            if EMAIL_RE.search(line) or URL_RE.search(line) or PHONE_RE.search(line):
                # Check if name is before a pipe separator on the first line
                if "|" in line:
                    first_part = line.split("|", 1)[0].strip()
                    if 2 <= len(first_part.split()) <= 4 and not re.search(r"\d", first_part):
                        full_name = first_part
                        break
                continue
            if re.search(r"\d", line):
                continue
            words = line.strip(" |-•").split()
            if 2 <= len(words) <= 4 and all(re.match(r"^[A-Za-z.'-]+$", w) for w in words):
                full_name = " ".join(words)
                break

    return {
        "full_name": full_name,
        "email": email,
        "phone": phone,
        "location": location,
    }


def _group_blocks(lines: list[str]) -> list[list[str]]:
    blocks: list[list[str]] = []
    current: list[str] = []
    for line in lines:
        if not line:
            if current:
                blocks.append(current)
                current = []
        else:
            current.append(line)
    if current:
        blocks.append(current)
    return blocks


def _extract_education(lines: list[str]) -> list[dict[str, Any]]:
    if not lines:
        return []
    blocks = _group_blocks(lines)
    # If there are no blank lines separating education entries, group by lines with degree/institution
    if len(blocks) == 1 and len(blocks[0]) > 2:
        split_blocks: list[list[str]] = []
        curr: list[str] = []
        for line in blocks[0]:
            if curr and (DEGREE_KEYWORDS.search(line) or INSTITUTION_KEYWORDS.search(line)) and len(curr) >= 2:
                split_blocks.append(curr)
                curr = [line]
            else:
                curr.append(line)
        if curr:
            split_blocks.append(curr)
        blocks = split_blocks

    entries: list[dict[str, Any]] = []
    for block in blocks:
        joined = " | ".join(block)
        institution: str | None = None
        degree: str | None = None
        field_of_study: str | None = None
        start_year: str | None = None
        end_year: str | None = None
        grade: str | None = None

        year_range = YEAR_RANGE_RE.search(joined)
        if year_range:
            start_year = year_range.group(1).strip()
            end_year = year_range.group(2).strip()
        else:
            years = SINGLE_YEAR_RE.findall(joined)
            if len(years) >= 2:
                start_year, end_year = years[0], years[1]
            elif len(years) == 1:
                end_year = years[0]

        gpa_match = GPA_RE.search(joined)
        if gpa_match:
            grade = (gpa_match.group(1) or gpa_match.group(2) or "").strip()

        for line in block:
            for part in [p.strip() for p in re.split(r"\s*\|\s*|\s+—\s+|\s+-\s+", line) if p.strip()]:
                if not institution and INSTITUTION_KEYWORDS.search(part):
                    institution = YEAR_RANGE_RE.sub("", part).strip(" ,|-")
                if not degree and DEGREE_KEYWORDS.search(part):
                    cleaned_deg = YEAR_RANGE_RE.sub("", GPA_RE.sub("", part)).strip(" ,|-")
                    in_match = re.search(r"^(.+?)\s+in\s+(.+)$", cleaned_deg, re.I)
                    if in_match:
                        degree = in_match.group(1).strip()
                        field_of_study = in_match.group(2).strip(" ,|-")
                    else:
                        degree = cleaned_deg

        if institution or degree or end_year:
            entries.append(
                {
                    "institution": institution,
                    "degree": degree,
                    "field_of_study": field_of_study,
                    "start_year": start_year,
                    "end_year": end_year,
                    "grade": grade,
                }
            )
    return entries


def _extract_skills(skill_lines: list[str], full_text: str) -> dict[str, list[str]]:
    buckets: dict[str, list[str]] = {
        "programming_languages": [],
        "frameworks": [],
        "databases": [],
        "tools": [],
        "technical_skills": [],
        "soft_skills": [],
    }
    seen_lower: set[str] = set()

    def _add(bucket: str, label: str) -> None:
        norm = label.strip()
        if not norm:
            return
        key = norm.lower()
        if key not in seen_lower:
            seen_lower.add(key)
            buckets[bucket].append(norm)

    def _classify_token(token: str) -> None:
        clean = token.strip(" .•-*")
        if not clean or len(clean) > 50:
            return
        low = clean.lower()
        if low in PROGRAMMING_LANGUAGES:
            _add("programming_languages", clean)
        elif low in FRAMEWORKS:
            _add("frameworks", clean)
        elif low in DATABASES:
            _add("databases", clean)
        elif low in TOOLS:
            _add("tools", clean)
        elif low in SOFT_SKILLS:
            _add("soft_skills", clean)
        else:
            _add("technical_skills", clean)

    # First parse explicit items from the Skills section
    for line in skill_lines:
        stripped = BULLET_PREFIX_RE.sub("", line).strip()
        if ":" in stripped:
            label_part, items_part = stripped.split(":", 1)
            label_low = label_part.strip().lower()
            items = [i.strip() for i in re.split(r"[,;/|]", items_part) if i.strip()]
            for item in items:
                if "soft" in label_low:
                    _add("soft_skills", item)
                else:
                    _classify_token(item)
        else:
            items = [i.strip() for i in re.split(r"[,;/|]", stripped) if i.strip()]
            for item in items:
                _classify_token(item)

    # Also match unambiguous canonical technologies explicitly mentioned in resume text
    # without inventing skills or assuming experience
    text_lower = full_text.lower()
    canonical_catalog = [
        ("programming_languages", sorted(PROGRAMMING_LANGUAGES, key=len, reverse=True)),
        ("frameworks", sorted(FRAMEWORKS, key=len, reverse=True)),
        ("databases", sorted(DATABASES, key=len, reverse=True)),
        ("tools", sorted(TOOLS, key=len, reverse=True)),
    ]
    for bucket, terms in canonical_catalog:
        for term in terms:
            if len(term) <= 2 and term not in {"go", "c#", "r"}:
                continue
            pattern = re.compile(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", re.I)
            match = pattern.search(text_lower)
            if match:
                _add(bucket, full_text[match.start() : match.end()])

    return buckets


def _parse_role_header(line: str) -> tuple[str | None, str | None, str | None]:
    duration = None
    year_match = YEAR_RANGE_RE.search(line)
    if year_match:
        duration = year_match.group(0).strip()
        line = line[: year_match.start()] + line[year_match.end() :]
    line = line.strip(" |,-–—()")

    company: str | None = None
    job_title: str | None = None

    if " at " in line.lower():
        parts = re.split(r"\s+at\s+", line, maxsplit=1, flags=re.I)
        job_title = parts[0].strip() or None
        company = parts[1].strip(" |,-") or None
    elif "|" in line:
        parts = [p.strip() for p in line.split("|") if p.strip()]
        if len(parts) >= 2:
            job_title = parts[0]
            company = parts[1]
        elif parts:
            job_title = parts[0]
    elif " — " in line or " - " in line:
        parts = [p.strip() for p in re.split(r"\s+[—-]\s+", line, maxsplit=1) if p.strip()]
        if len(parts) == 2:
            job_title, company = parts[0], parts[1]
        elif parts:
            job_title = parts[0]
    else:
        job_title = line or None

    return company, job_title, duration


def _extract_experience(lines: list[str]) -> list[dict[str, Any]]:
    if not lines:
        return []
    # Split entries by blank lines or non-bullet header lines followed by bullets
    entries_lines: list[list[str]] = []
    curr: list[str] = []
    for line in lines:
        if not line:
            if curr:
                entries_lines.append(curr)
                curr = []
            continue
        is_bullet = bool(BULLET_PREFIX_RE.match(line))
        if curr and not is_bullet and any(BULLET_PREFIX_RE.match(prev) for prev in curr):
            entries_lines.append(curr)
            curr = [line]
        else:
            curr.append(line)
    if curr:
        entries_lines.append(curr)

    results: list[dict[str, Any]] = []
    for block in entries_lines:
        header_parts: list[str] = []
        responsibilities: list[str] = []
        achievements: list[str] = []

        for line in block:
            if BULLET_PREFIX_RE.match(line):
                bullet = BULLET_PREFIX_RE.sub("", line).strip()
                if re.search(
                    r"\b(?:achieved|improved|reduced|increased|saved|awarded|delivered|\d+%)\b",
                    bullet,
                    re.I,
                ):
                    achievements.append(bullet)
                else:
                    responsibilities.append(bullet)
            else:
                header_parts.append(line)

        company = None
        job_title = None
        duration = None
        if header_parts:
            combined_header = " | ".join(header_parts)
            company, job_title, duration = _parse_role_header(combined_header)

        if company or job_title or responsibilities or achievements:
            results.append(
                {
                    "company": company,
                    "job_title": job_title,
                    "duration": duration,
                    "responsibilities": responsibilities,
                    "achievements": achievements,
                }
            )
    return results


def _extract_projects(lines: list[str]) -> list[dict[str, Any]]:
    if not lines:
        return []
    blocks: list[list[str]] = []
    curr: list[str] = []
    for line in lines:
        if not line:
            if curr:
                blocks.append(curr)
                curr = []
            continue
        is_bullet = bool(BULLET_PREFIX_RE.match(line))
        if curr and not is_bullet and any(BULLET_PREFIX_RE.match(prev) for prev in curr):
            blocks.append(curr)
            curr = [line]
        else:
            curr.append(line)
    if curr:
        blocks.append(curr)

    all_known_tech = PROGRAMMING_LANGUAGES | FRAMEWORKS | DATABASES | TOOLS
    projects: list[dict[str, Any]] = []

    for block in blocks:
        first_line = BULLET_PREFIX_RE.sub("", block[0]).strip()
        project_name = first_line
        inline_techs: list[str] = []
        if "|" in first_line:
            parts = [p.strip() for p in first_line.split("|", 1)]
            project_name = parts[0]
            if len(parts) > 1:
                inline_techs = [t.strip() for t in re.split(r"[,;/]", parts[1]) if t.strip()]

        description_parts: list[str] = []
        responsibilities: list[str] = []
        achievements: list[str] = []
        techs_found: list[str] = list(inline_techs)
        seen_tech = {t.lower() for t in techs_found}

        for line in block[1:]:
            tech_line = re.match(r"^(?:Tech(?:nologies)?|Stack|Tools)\s*:\s*(.+)$", line, re.I)
            if tech_line:
                for t in re.split(r"[,;/|]", tech_line.group(1)):
                    clean_t = t.strip()
                    if clean_t and clean_t.lower() not in seen_tech:
                        seen_tech.add(clean_t.lower())
                        techs_found.append(clean_t)
                continue

            if BULLET_PREFIX_RE.match(line):
                bullet = BULLET_PREFIX_RE.sub("", line).strip()
                if re.search(r"\b(?:improved|reduced|increased|achieved|\d+%)\b", bullet, re.I):
                    achievements.append(bullet)
                else:
                    responsibilities.append(bullet)
            else:
                description_parts.append(line)

        block_text = " ".join(block)
        for term in sorted(all_known_tech, key=len, reverse=True):
            if len(term) <= 2 and term not in {"go", "c#", "r"}:
                continue
            m = re.search(rf"(?<![A-Za-z0-9]){re.escape(term)}(?![A-Za-z0-9])", block_text, re.I)
            if m:
                val = block_text[m.start() : m.end()]
                if val.lower() not in seen_tech:
                    seen_tech.add(val.lower())
                    techs_found.append(val)

        projects.append(
            {
                "project_name": project_name or None,
                "description": " ".join(description_parts).strip() or None,
                "technologies": techs_found,
                "responsibilities": responsibilities,
                "achievements": achievements,
            }
        )
    return projects


def _extract_certifications(lines: list[str]) -> list[dict[str, Any]]:
    certs: list[dict[str, Any]] = []
    for line in lines:
        if not line:
            continue
        cleaned = BULLET_PREFIX_RE.sub("", line).strip()
        date_val: str | None = None
        year_match = SINGLE_YEAR_RE.search(cleaned)
        if year_match:
            date_val = year_match.group(0)
            cleaned = (cleaned[: year_match.start()] + cleaned[year_match.end() :]).strip(" |,-()")

        parts = [p.strip() for p in re.split(r"\s*\|\s*|\s+[—-]\s+", cleaned) if p.strip()]
        name = parts[0] if parts else cleaned
        issuer = parts[1] if len(parts) > 1 else None
        if name:
            certs.append(
                {
                    "name": name,
                    "issuing_organization": issuer,
                    "date": date_val,
                }
            )
    return certs


def _extract_simple_list(lines: list[str]) -> list[str]:
    items: list[str] = []
    for line in lines:
        if not line:
            continue
        cleaned = BULLET_PREFIX_RE.sub("", line).strip()
        if cleaned:
            items.append(cleaned)
    return items


def extract_structured_profile(raw_text: str) -> dict[str, Any]:
    """Deterministically extract factual structured information from resume text."""
    header_lines, sections = _split_sections(raw_text)

    personal_info = _extract_personal_info(header_lines, raw_text)
    education = _extract_education(sections.get("education", []))
    skills = _extract_skills(sections.get("skills", []), raw_text)
    experience = _extract_experience(sections.get("experience", []))
    projects = _extract_projects(sections.get("projects", []))
    certifications = _extract_certifications(sections.get("certifications", []))

    internships = _extract_experience(sections.get("internships", []))
    additional_sections = {
        "internships": internships,
        "achievements": _extract_simple_list(sections.get("achievements", [])),
        "publications": _extract_simple_list(sections.get("publications", [])),
        "extracurricular_activities": _extract_simple_list(sections.get("extracurricular", [])),
    }

    return {
        "personal_info": personal_info,
        "education": education,
        "skills": skills,
        "experience": experience,
        "projects": projects,
        "certifications": certifications,
        "additional_sections": additional_sections,
    }
