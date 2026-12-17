import { NextResponse } from "next/server";

import { sameOriginMutation } from "@/lib/admin/access-policy";
import { getOpenRole } from "@/lib/admin/cms/public";
import { answerProblems, applicationProblems, MAX_APPLICATION_BYTES, tidyAnswer, webLink } from "@/lib/careers";
import { GrowthError, growthRequest } from "@/lib/growth-server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/** The public application form. The resume goes to the private API only; nothing is written to the website's own files. */
export async function POST(req: Request) {
  if (!sameOriginMutation(req)) return fail("Request origin was not accepted.", 403);
  const length = Number(req.headers.get("content-length"));
  if (!Number.isSafeInteger(length) || length < 1) return fail("The application could not be read. Please try again.", 411);
  if (length > MAX_APPLICATION_BYTES) return fail("Your resume is larger than 5 MB. Please attach a smaller PDF.", 413);

  const form = await req.formData().catch(() => null);
  if (!form) return fail("The application could not be read. Please try again.", 400);
  const text = (name: string) => {
    const value = form.get(name);
    // A form sends each line break as two characters, so an answer of the full length would arrive too long.
    return typeof value === "string" ? value.replace(/\r\n/g, "\n") : "";
  };
  // A field people never see. Only a script fills it in, and it is told nothing.
  if (text("website")) return NextResponse.json({ ok: true }, { status: 201 });

  const role = await getOpenRole(text("role"));
  if (!role) return fail("This role is no longer open for applications.", 410);

  const file = form.get("resume");
  const resume = file instanceof File ? file : null;
  const values = {
    name: text("name"),
    email: text("email"),
    phone: text("phone"),
    portfolioUrl: text("portfolioUrl"),
    message: text("message"),
    consent: text("consent") === "yes",
  };
  // The role as saved says what was asked; the browser only supplies the answers.
  const questions = role.questions ?? [], answers = Object.fromEntries(questions.map((q) => [q.id, text(`q-${q.id}`)]));
  const problem = Object.values(applicationProblems(values, resume))[0] ?? Object.values(answerProblems(questions, answers))[0];
  if (problem || !resume) return fail(problem ?? "Please attach your resume.", 400);

  try {
    await growthRequest("/careers/applications", {
      method: "POST",
      body: JSON.stringify({
        ...values,
        portfolioUrl: webLink(values.portfolioUrl),
        jobId: role.id,
        jobSlug: role.slug,
        jobTitle: role.role,
        answers: questions.map((q) => ({ question: q.label, answer: tidyAnswer(q, answers[q.id]) })).filter((a) => a.answer),
        resume: Buffer.from(await resume.arrayBuffer()).toString("base64"),
      }),
    }, false);
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    return error instanceof GrowthError
      ? fail(error.message, error.status)
      : fail("We could not save your application. Please try again; your details are still here.", 503);
  }
}
