import Link from "next/link";
import type { ComponentProps } from "react";

export type ButtonVariant = "primary" | "dark" | "outline" | "sobreVerde";
type Variant = ButtonVariant;

const base =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-5 py-2 font-bold " +
  "transition-colors disabled:cursor-not-allowed disabled:opacity-60";

const variants: Record<Variant, string> = {
  primary: "bg-verde text-white shadow-cartao hover:bg-musgo",
  dark: "bg-preto text-white shadow-cartao hover:bg-verde",
  outline: "border border-campo bg-papel text-preto hover:border-verde hover:bg-creme",
  /** Botão discreto sobre fundo verde (barra lateral). */
  sobreVerde: "border border-verde-claro/60 text-white hover:bg-white/10",
};

export function buttonClass(variant: Variant = "primary", extra = ""): string {
  return `${base} ${variants[variant]} ${extra}`.trim();
}

type ButtonProps = ComponentProps<"button"> & { variant?: Variant };

export function Button({ variant, className, type = "button", ...props }: ButtonProps) {
  return <button type={type} className={buttonClass(variant, className)} {...props} />;
}

type ButtonLinkProps = ComponentProps<typeof Link> & { variant?: Variant };

export function ButtonLink({ variant, className, ...props }: ButtonLinkProps) {
  return <Link className={buttonClass(variant, className)} {...props} />;
}
