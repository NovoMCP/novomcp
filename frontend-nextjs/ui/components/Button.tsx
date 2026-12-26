import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

// Button styles from the NovoMCP style guide. Links that look like buttons use
// buttonVariants() for their className. One primary button per screen.
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-sm border font-medium cursor-pointer transition-colors pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:border-border disabled:bg-surface disabled:text-ink-subtle [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "border-transparent bg-action text-on-action hover:bg-action-hover",
        secondary: "border-border-strong text-ink hover:border-ink hover:bg-surface",
      },
      size: {
        default: "min-h-9 px-3.5 text-sm",
        sm: "min-h-7 px-2.5 text-xs",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

function Button({ className, variant, size, ...props }: ButtonProps) {
  return <button className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { Button, buttonVariants };
