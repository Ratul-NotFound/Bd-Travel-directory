/// <reference types="astro/client" />
import type { SafeAdminUser } from "@64places/db";

declare global {
  namespace App {
    interface Locals {
      adminUser?: SafeAdminUser | null;
      csrfToken?: string | null;
    }
  }
}
