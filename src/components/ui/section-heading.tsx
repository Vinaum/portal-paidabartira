/** Cabeçalho de seção: rótulo curto (opcional) e título. */
export function SectionHeading({
  number,
  title,
  kicker,
  as: Tag = "h2",
}: {
  number?: string;
  title: string;
  kicker?: string;
  as?: "h1" | "h2" | "h3";
}) {
  const size = Tag === "h1" ? "text-3xl sm:text-4xl font-extrabold" : "text-2xl sm:text-3xl font-bold";
  return (
    <header>
      {number || kicker ? (
        <p className="rotulo flex gap-3 text-mostarda-escuro">
          {number ? <span aria-hidden="true">{number}</span> : null}
          {kicker ? <span>{kicker}</span> : null}
        </p>
      ) : null}
      <Tag className={`mt-1 tracking-tight text-preto ${size}`}>{title}</Tag>
    </header>
  );
}
