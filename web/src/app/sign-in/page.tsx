import { Logo } from "@/components/logo";
import { SignInForm } from "@/components/sign-in-form";
import { ROLE_LABEL, roleOf, type Role } from "@/lib/rules";
import { getSite } from "@/lib/site";

export const dynamic = "force-dynamic";

const ROLES: Role[] = ["investigator", "qa"];

export default async function SignIn() {
  const site = await getSite();
  return (
    <div className="mx-auto max-w-sm py-20">
      <h1 className="mb-8 flex items-center justify-center gap-3 text-5xl font-semibold tracking-tight">
        <Logo size={48} />
        Trace
      </h1>
      <SignInForm
        roles={ROLES.map((role) => ({
          key: role,
          label: ROLE_LABEL[role],
          people: site.people.filter((p) => roleOf(p) === role).map((p) => ({ id: p.id, name: p.name })),
        }))}
      />
    </div>
  );
}
