export type ResumeProcessingStatus = "uploaded" | "processing" | "completed" | "failed";
export type ResumeAnalysisStatus = "pending" | "completed" | "unavailable" | "failed";

export interface ResumePersonalInfo {
  full_name: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
}

export interface ResumeEducationItem {
  institution: string | null;
  degree: string | null;
  field_of_study: string | null;
  start_year: string | null;
  end_year: string | null;
  grade: string | null;
}

export interface ResumeSkills {
  programming_languages: string[];
  frameworks: string[];
  databases: string[];
  tools: string[];
  technical_skills: string[];
  soft_skills: string[];
}

export interface ResumeExperienceItem {
  company: string | null;
  job_title: string | null;
  duration: string | null;
  responsibilities: string[];
  achievements: string[];
}

export interface ResumeProjectItem {
  project_name: string | null;
  description: string | null;
  technologies: string[];
  responsibilities: string[];
  achievements: string[];
}

export interface ResumeCertificationItem {
  name: string | null;
  issuing_organization: string | null;
  date: string | null;
}

export interface ResumeAdditionalSections {
  internships: ResumeExperienceItem[];
  achievements: string[];
  publications: string[];
  extracurricular_activities: string[];
}

export interface ExtractedResumeProfile {
  id: string;
  resume_id: string;
  personal_info: ResumePersonalInfo;
  education: ResumeEducationItem[];
  skills: ResumeSkills;
  experience: ResumeExperienceItem[];
  projects: ResumeProjectItem[];
  certifications: ResumeCertificationItem[];
  additional_sections: ResumeAdditionalSections;
  is_user_edited: boolean;
  created_at: string;
  updated_at: string;
}

export interface UpdateExtractedProfilePayload {
  personal_info?: Partial<ResumePersonalInfo>;
  education?: ResumeEducationItem[];
  skills?: ResumeSkills;
  experience?: ResumeExperienceItem[];
  projects?: ResumeProjectItem[];
  certifications?: ResumeCertificationItem[];
  additional_sections?: ResumeAdditionalSections;
}

export interface ResumeAnalysis {
  id: string;
  resume_id: string;
  status: ResumeAnalysisStatus;
  provider_name: string;
  model_name: string;
  summary: string;
  technical_skill_analysis: string;
  strengths: string[];
  missing_or_unclear_info: string[];
  project_presentation_quality: string;
  experience_relevance: string;
  education_summary: string;
  improvement_suggestions: string[];
  recommended_technical_topics: string[];
  potential_interview_areas: string[];
  error_message: string;
  analyzed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ResumeSummary {
  id: string;
  original_filename: string;
  file_type: "pdf" | "docx";
  mime_type: string;
  file_size: number;
  processing_status: ResumeProcessingStatus;
  requires_ocr: boolean;
  page_count: number;
  extraction_error: string;
  processed_at: string | null;
  analysis_status: ResumeAnalysisStatus;
  has_extracted_profile: boolean;
  created_at: string;
  updated_at: string;
}

export interface ResumeDetail extends ResumeSummary {
  raw_extracted_text: string;
  extracted_profile: ExtractedResumeProfile | null;
  analysis: ResumeAnalysis | null;
}

export interface AIProviderStatus {
  provider_name: string;
  model_name: string;
  available: boolean;
  message: string;
}
