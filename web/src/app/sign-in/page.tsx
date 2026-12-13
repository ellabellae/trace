import { signIn } from "@/app/actions";
import { ROLE_LABEL, roleOf, type Role } from "@/lib/rules";
import { getSite } from "@/lib/site";

export const dynamic = "force-dynamic";

const CAN_DO: Record<Role, string> = {
  investigator: "Assign a deviation to themselves, work the steps, recommend a CAPA.",
  qa: "Everything an investigator can, plus approve or return an investigation they do not own.",
  manager: "Open a CAPA or decline one with a reason.",
};

// No passwords: pick who you are. The choice is kept in this browser.
export default async function SignIn() {
  const site = await getSite();
  const roles: Role[] = ["investigator", "qa", "manager"];
  return (
    <div className="mx-auto max-w-3xl py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Who are you?</h1>
      <p className="mt-1 text-muted">
        There are no passwords. Pick a person from the site, and Trace remembers the choice in this browser. What you
        can do follows from their role.
      </p>
      <div className="mt-6 space-y-6">
        {roles.map((role) => (
          <section key={role} className="rounded-xl border border-line bg-surface p-5">
            <h2 className="text-base font-semibold">{ROLE_LABEL[role]}</h2>
            <p className="text-sm text-muted">{CAN_DO[role]}</p>
            <ul className="mt-3 grid gap-2 sm:grid-cols-2">
              {site.people
                .filter((p) => roleOf(p) === role)
                .map((p) => (
                  <li key={p.id}>
                    <form action={signIn}>
                      <input type="hidden" name="person_id" value={p.id} />
                      <button
                        type="submit"
                        className="flex w-full items-baseline justify-between gap-3 rounded-lg border border-line px-3 py-2 text-left hover:border-accent hover:bg-accent-soft/40"
                      >
                        <span className="font-medium">{p.name}</span>
                        <span className="text-xs text-muted">
                          {p.role}, shift {p.shift}
                        </span>
                      </button>
                    </form>
                  </li>
                ))}
            </ul>
          </section>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">
        The site&apos;s other people (operators, analysts, technicians) are named in its records but do not use Trace.
      </p>
    </div>
  );
}
