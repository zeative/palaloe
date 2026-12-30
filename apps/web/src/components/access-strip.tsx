import { FEATURES, type TAccess } from "@palaloe/contracts";
import { Icon } from "@/components/icon";
import { FEATURE_META, LEVEL_LABEL } from "@/constants/features";
import { cn } from "@/utils/classname";

/**
 * What a role opens, at a glance: a dark tile is to change, a light one to look
 * at, and what is hardly there it does not have.
 */
export function AccessStrip({
  access,
  className,
}: {
  access: TAccess;
  className?: string;
}) {
  return (
    <ul className={cn("flex flex-wrap gap-1", className)}>
      {FEATURES.map((feature) => {
        const { label, icon } = FEATURE_META()[feature];
        const level = access[feature];
        const text = `${label}: ${LEVEL_LABEL()[level]}`;
        return (
          <li
            key={feature}
            title={text}
            className={cn(
              "grid size-5.5 place-items-center rounded-md",
              level === "edit"
                ? "bg-foreground text-background"
                : level === "view"
                  ? "bg-muted text-muted-foreground"
                  : "text-subtle-foreground/35",
            )}
          >
            <Icon icon={icon} className="size-3.5" aria-hidden />
            <span className="sr-only">{text}</span>
          </li>
        );
      })}
    </ul>
  );
}
