interface HeaderProps {
  title: string;
  subtitle?: string;
  /** Buttons for the page's main actions, shown on the right. */
  actions?: React.ReactNode;
}

/** The title bar at the top of each page. On larger screens it stays in view while the page scrolls; on phones it scrolls away to leave room. */
export function Header({ title, subtitle, actions }: HeaderProps) {
  return (
    <header className="z-20 border-b border-border bg-background/95 backdrop-blur lg:sticky lg:top-0">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <h1 className="truncate font-display text-lg font-semibold tracking-tight text-foreground sm:text-xl">{title}</h1>
          {subtitle && <p className="truncate text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
    </header>
  );
}
