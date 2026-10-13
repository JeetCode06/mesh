import Link from "next/link";
import { Avatar } from "@/components/avatar";
import type { PersonSummary } from "@/lib/api/types";

export function PersonRow({
  person,
  departmentLabel,
  children,
}: {
  person: PersonSummary;
  departmentLabel?: string;
  children?: React.ReactNode;
}) {
  const detail = [departmentLabel, person.batch_year ? `Batch ${person.batch_year}` : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <Avatar name={person.name} src={person.avatar_url} size={36} />
      <Link href={`/people/${person.id}`} className="flex-1 min-w-0 hover:text-primary">
        <p className="text-sm font-medium text-text-primary truncate">{person.name}</p>
        {detail && <p className="text-xs text-text-secondary truncate">{detail}</p>}
      </Link>
      {children}
    </div>
  );
}
