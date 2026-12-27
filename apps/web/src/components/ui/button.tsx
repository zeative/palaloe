"use client";

import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { useCanEdit } from "@/stores/auth";
import { cn } from "@/utils/classname";
import { Spinner } from "./spinner";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-[color,background-color,border-color,box-shadow,opacity,translate] duration-(--duration-fast) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg:not([class*='size-'])]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-ink hover:bg-primary/88 active:translate-y-px active:shadow-none",
        destructive:
          "bg-destructive text-destructive-foreground shadow-ink hover:bg-destructive/90 active:translate-y-px active:shadow-none",
        outline:
          "border border-input bg-background shadow-key hover:border-subtle-foreground/45 active:translate-y-px active:shadow-none data-[state=open]:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-secondary/80",
        ghost:
          "hover:bg-accent hover:text-accent-foreground active:bg-input/60 data-[state=open]:bg-accent",
        link: "text-primary underline-offset-4 hover:underline",
        // AI actions ("Draft with AI"): the one place a button wears the brand.
        brand: "bg-brand-soft text-brand-text hover:bg-brand-soft/70",
      },
      size: {
        default: "h-9 px-3.5 touch:h-11 touch:px-4",
        sm: "h-8 gap-1.5 px-3 touch:h-10 touch:px-3.5",
        lg: "h-10 px-5 touch:h-12",
        xs: "h-7 gap-1.5 px-2 text-xs touch:h-9 touch:px-3 touch:text-sm [&_svg:not([class*='size-'])]:size-3.5",
        icon: "size-9 touch:size-11",
        "icon-sm": "size-8 touch:size-11",
        // In dense rows.
        "icon-xs": "size-7 touch:size-10",
        "icon-lg": "size-10 touch:size-12",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  isLoading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      className,
      variant,
      size,
      asChild = false,
      isLoading = false,
      children,
      disabled,
      ...props
    },
    ref,
  ) => {
    const Comp = asChild ? Slot : "button";
    // What a form would send, where someone may only look.
    const canEdit = useCanEdit();
    const isBarred = props.type === "submit" && !canEdit;
    return (
      <Comp
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        disabled={(disabled ?? isLoading) || isBarred}
        {...props}
      >
        {/* Slot needs exactly one child, so asChild never gets the spinner sibling. */}
        {asChild ? (
          children
        ) : (
          <>
            {isLoading && <Spinner />}
            {children}
          </>
        )}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
