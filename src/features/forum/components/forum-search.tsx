import { buttonClass } from "@/components/ui/button";

/** Busca por GET: o endereço guarda a pesquisa e funciona sem JavaScript. */
export function ForumSearch({ defaultValue }: { defaultValue: string }) {
  return (
    <form action="/forum" method="get" role="search" className="flex flex-wrap items-end gap-2">
      <div className="flex flex-col gap-1">
        <label htmlFor="q" className="font-semibold">
          Buscar no fórum
        </label>
        <input
          id="q"
          name="q"
          type="search"
          maxLength={80}
          defaultValue={defaultValue}
          className="block min-h-11 w-64 rounded-sm border-2 border-sepia bg-creme px-3 py-2 text-preto focus:border-verde"
        />
      </div>
      <button type="submit" className={buttonClass("outline")}>
        Buscar
      </button>
    </form>
  );
}
