"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import * as DropdownPrimitive from "@radix-ui/react-dropdown-menu";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { X, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";

// ------------------------------------------------------------------ button
const buttonStyles = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none select-none",
  {
    variants: {
      variant: {
        primary: "bg-ink text-paper hover:bg-ink-2",
        accent: "bg-lime text-ink hover:brightness-95 border border-ink/15",
        outline: "border border-rule-2 bg-paper text-ink hover:border-ink",
        ghost: "text-ink-2 hover:bg-sunk hover:text-ink",
        danger: "bg-coral text-white hover:bg-coral-ink",
        link: "text-ink underline underline-offset-4 decoration-rule-2 hover:decoration-ink px-0",
      },
      size: { sm: "h-7 px-2.5 text-[12.5px] rounded-sm", md: "h-8.5 px-3.5 text-[13px] rounded-sm", lg: "h-10 px-4 text-sm rounded-sm", icon: "h-8 w-8 rounded-sm" },
    },
    defaultVariants: { variant: "outline", size: "md" },
  },
);
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonStyles> { asChild?: boolean; loading?: boolean }
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, asChild, loading, children, disabled, ...props }, ref) => {
  const Comp = asChild ? Slot : "button";
  return (
    <Comp ref={ref} className={cn(buttonStyles({ variant, size }), className)} disabled={disabled || loading} {...props}>
      {asChild ? children : <>{loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{children}</>}
    </Comp>
  );
});
Button.displayName = "Button";

// ------------------------------------------------------------------ inputs
const field = "w-full rounded-sm border border-rule-2 bg-paper px-2.5 text-[13px] text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none aria-[invalid=true]:border-coral";
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, "h-8.5", className)} {...p} />
));
Input.displayName = "Input";
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, ...p }, ref) => (
  <textarea ref={ref} className={cn(field, "min-h-[72px] py-2 leading-snug", className)} {...p} />
));
Textarea.displayName = "Textarea";
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <select ref={ref} className={cn(field, "h-8.5 pr-7 appearance-none bg-[length:10px] bg-[right_9px_center] bg-no-repeat", className)}
    style={{ backgroundImage: "url(\"data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%231a1b18' stroke-width='1.4'/></svg>\")" }} {...p}>
    {children}
  </select>
));
Select.displayName = "Select";

export function Field({ label, hint, error, children, className, htmlFor }: { label: string; hint?: React.ReactNode; error?: string; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <div className={cn("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="text-[12px] font-medium text-ink-2">{label}</label>
      {children}
      {error ? <span className="text-[11.5px] text-coral-ink">{error}</span> : hint ? <span className="text-[11.5px] text-ink-3">{hint}</span> : null}
    </div>
  );
}

// ------------------------------------------------------------------ badges
const badgeStyles = cva("inline-flex items-center gap-1 rounded-xs px-1.5 h-5 text-[11px] font-medium mono whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-sunk text-ink-2",
      ink: "bg-ink text-paper",
      lime: "bg-lime text-ink",
      coral: "bg-coral-wash text-coral-ink",
      amber: "bg-amber-wash text-[#8a5a0b]",
      good: "bg-lime-wash text-good",
      outline: "border border-rule-2 text-ink-2",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ tone, className, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeStyles>) {
  return <span className={cn(badgeStyles({ tone }), className)} {...p} />;
}

// ------------------------------------------------------------------ dialog
export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export function DialogContent({ title, description, children, className, wide }: { title: string; description?: string; children: React.ReactNode; className?: string; wide?: boolean }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-ink/30 data-[state=open]:animate-in" />
      <DialogPrimitive.Content className={cn("fixed left-1/2 top-[6vh] z-50 max-h-[88vh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-md border border-rule-2 bg-paper shadow-[0_24px_60px_-20px_rgba(26,27,24,.45)]", wide ? "max-w-3xl" : "max-w-lg", className)}>
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-rule bg-paper px-5 py-3.5">
          <div>
            <DialogPrimitive.Title className="text-[16px] font-semibold">{title}</DialogPrimitive.Title>
            {description ? <DialogPrimitive.Description className="mt-0.5 text-[12.5px] text-ink-3">{description}</DialogPrimitive.Description> : <DialogPrimitive.Description className="sr-only">{title}</DialogPrimitive.Description>}
          </div>
          <DialogPrimitive.Close className="rounded-sm p-1 text-ink-3 hover:bg-sunk hover:text-ink" aria-label="Close"><X className="h-4 w-4" /></DialogPrimitive.Close>
        </div>
        <div className="px-5 py-4">{children}</div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

// ------------------------------------------------------------------ tabs
export const Tabs = TabsPrimitive.Root;
export function TabsList({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.List>) {
  return <TabsPrimitive.List className={cn("inline-flex items-center gap-0.5 rounded-sm border border-rule-2 bg-paper p-0.5", className)} {...p} />;
}
export function TabsTrigger({ className, ...p }: React.ComponentProps<typeof TabsPrimitive.Trigger>) {
  return <TabsPrimitive.Trigger className={cn("inline-flex h-7 items-center gap-1.5 rounded-xs px-2.5 text-[12.5px] font-medium text-ink-2 hover:text-ink data-[state=active]:bg-ink data-[state=active]:text-paper", className)} {...p} />;
}
export const TabsContent = TabsPrimitive.Content;

// ------------------------------------------------------------------ tooltip / popover / dropdown
export function Tip({ content, children, side = "top" }: { content: React.ReactNode; children: React.ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipPrimitive.Provider delayDuration={150}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content side={side} sideOffset={6} className="z-50 max-w-xs rounded-sm bg-ink px-2.5 py-1.5 text-[12px] leading-snug text-paper">
            {content}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;
export function PopoverContent({ className, align = "end", ...p }: React.ComponentProps<typeof PopoverPrimitive.Content>) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content align={align} sideOffset={8} className={cn("z-50 rounded-md border border-rule-2 bg-paper shadow-[0_18px_40px_-18px_rgba(26,27,24,.4)]", className)} {...p} />
    </PopoverPrimitive.Portal>
  );
}
export const Dropdown = DropdownPrimitive.Root;
export const DropdownTrigger = DropdownPrimitive.Trigger;
export function DropdownContent({ className, ...p }: React.ComponentProps<typeof DropdownPrimitive.Content>) {
  return (
    <DropdownPrimitive.Portal>
      <DropdownPrimitive.Content sideOffset={6} align="end" className={cn("z-50 min-w-[180px] rounded-md border border-rule-2 bg-paper p-1 shadow-[0_18px_40px_-18px_rgba(26,27,24,.4)]", className)} {...p} />
    </DropdownPrimitive.Portal>
  );
}
export function DropdownItem({ className, ...p }: React.ComponentProps<typeof DropdownPrimitive.Item>) {
  return <DropdownPrimitive.Item className={cn("flex cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-sunk", className)} {...p} />;
}
export const DropdownSeparator = () => <DropdownPrimitive.Separator className="my-1 h-px bg-rule" />;

// ------------------------------------------------------------------ misc
export function ProgressBar({ value, tone = "ink", className, marker }: { value: number | null; tone?: "ink" | "lime" | "coral" | "amber"; className?: string; marker?: number | null }) {
  const v = Math.max(0, Math.min(1, value ?? 0));
  const m = marker != null ? Math.max(0, Math.min(1, marker)) : null;
  const color = { ink: "bg-ink", lime: "bg-lime", coral: "bg-coral", amber: "bg-amber" }[tone];
  return (
    <div className={cn("relative h-1.5 w-full rounded-full bg-sunk", className)} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full", color)} style={{ width: `${v * 100}%` }} />
      {m != null && <div className="absolute -top-1 h-3.5 w-px bg-ink" style={{ left: `${m * 100}%` }} title="Expected under linear pacing" />}
    </div>
  );
}

export function EmptyState({ title, body, action }: { title: string; body?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-2 rounded-md border border-dashed border-rule-2 px-5 py-6">
      <div className="text-[14px] font-semibold">{title}</div>
      {body && <div className="max-w-prose text-[13px] text-ink-2">{body}</div>}
      {action}
    </div>
  );
}

/** Small consistent tag explaining what kind of number something is. */
export function KindTag({ kind }: { kind: "anonymous" | "people" | "attributed" | "assumption" | "projection" | "observed" }) {
  const map = {
    anonymous: { t: "event count", tone: "outline" as const, tip: "Anonymous platform events — not unique people." },
    people: { t: "unique people", tone: "ink" as const, tip: "Distinct person_id." },
    attributed: { t: "attributed", tone: "neutral" as const, tip: "Recorded source relationship — not proof of incremental impact." },
    assumption: { t: "assumption", tone: "amber" as const, tip: "User-entered assumption, not a source fact." },
    projection: { t: "projection", tone: "lime" as const, tip: "Modelled from observed data and assumptions." },
    observed: { t: "observed", tone: "good" as const, tip: "Computed from imported historical records." },
  }[kind];
  return <Tip content={map.tip}><Badge tone={map.tone} className="cursor-help">{map.t}</Badge></Tip>;
}
