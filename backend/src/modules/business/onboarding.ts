import { AppError } from "../../lib/AppError.js";
export function onboardingEnabled() {
  return (
    process.env.PROJECT_ONBOARDING_ENABLED === "true" ||
    (process.env.NODE_ENV !== "production" &&
      process.env.PROJECT_ONBOARDING_ENABLED !== "false")
  );
}
export function requireOnboarding() {
  if (!onboardingEnabled())
    throw AppError.notFound("Project onboarding is disabled.");
}
