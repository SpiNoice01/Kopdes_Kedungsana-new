import type { AppRole } from "./roles";

export type AuthUser = {
  id: string;
  name: string;
  email: string;
  phone: string;
  role: AppRole;
};
