import { z } from "zod";

export const registerSchema = z
  .object({
    full_name: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters.")
      .max(150, "Full name must be at most 150 characters."),
    email: z.string().trim().email("Enter a valid email address."),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters.")
      .refine((val) => /[A-Za-z]/.test(val) && /[0-9]/.test(val), {
        message: "Password must contain at least one letter and one number.",
      }),
    confirm_password: z.string().min(1, "Please confirm your password."),
  })
  .refine((data) => data.password === data.confirm_password, {
    message: "Passwords do not match.",
    path: ["confirm_password"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Enter a valid email address."),
  password: z.string().min(1, "Password is required."),
});

export const profileSchema = z.object({
  full_name: z
    .string()
    .trim()
    .min(2, "Full name must be at least 2 characters.")
    .max(150, "Full name must be at most 150 characters."),
  phone_number: z
    .string()
    .trim()
    .max(20, "Phone number must be at most 20 characters.")
    .refine(
      (val) => val === "" || /^\+?[0-9\s\-().]{7,20}$/.test(val),
      "Enter a valid phone number."
    ),
  education: z.string().trim().max(255, "Education must be at most 255 characters."),
  current_role: z.string().trim().max(150, "Current role must be at most 150 characters."),
  bio: z.string().trim().max(1000, "Bio must be at most 1000 characters."),
});

export type RegisterFormValues = z.infer<typeof registerSchema>;
export type LoginFormValues = z.infer<typeof loginSchema>;
export type ProfileFormValues = z.infer<typeof profileSchema>;
