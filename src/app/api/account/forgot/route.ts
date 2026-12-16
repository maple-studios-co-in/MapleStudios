import { forwardAccountLink } from "@/lib/admin/account-link-proxy";

export const POST = (request: Request) =>
  forwardAccountLink(request, "/api/v1/auth/password-reset/request", "Password recovery is temporarily unavailable.");
