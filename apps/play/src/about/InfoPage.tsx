/**
 * The layout behind About, Help, Privacy and Terms: a heading, a lead line and sections of text.
 */

/** A paragraph can have one bold word or one link. A link with no `href` goes to `externalHref`. */
export type InfoPara =
  | string
  | { readonly pre: string; readonly term: string; readonly post: string }
  | { readonly pre: string; readonly link: string; readonly href?: string; readonly post: string };

export interface InfoSection {
  readonly id: string;
  readonly title: string;
  readonly paras: readonly InfoPara[];
}

export interface InfoPageCopy {
  readonly kicker?: string;
  readonly title: string;
  readonly leadPre: string;
  readonly leadLink: string;
  readonly leadPost: string;
  readonly sections: readonly InfoSection[];
}

export interface InfoPageProps {
  copy: InfoPageCopy;
  leadHref: string;
  testId: string;
  externalHref?: string;
}

export function InfoPage({ copy, leadHref, testId, externalHref }: InfoPageProps) {
  return (
    <div data-testid={testId} className="about-page">
      <div className="screen-heading">
        {copy.kicker !== undefined && <div className="screen-kicker">{copy.kicker}</div>}
        <h1 className="screen-title">{copy.title}</h1>
      </div>
      <p className="about-lead">
        {copy.leadPre}
        <a href={leadHref}>{copy.leadLink}</a>
        {copy.leadPost}
      </p>
      {copy.sections.map((section) => (
        <section key={section.id} id={section.id} className="panel">
          <h2 className="panel-title">{section.title}</h2>
          {section.paras.map((para, i) => {
            if (typeof para === 'string') return <p key={i}>{para}</p>;
            if ('link' in para) {
              const href = para.href ?? externalHref;
              if (href === undefined) return null;
              return (
                <p key={i}>
                  {para.pre}
                  <a href={href} target="_blank" rel="noreferrer">
                    {para.link}
                  </a>
                  {para.post}
                </p>
              );
            }
            return (
              <p key={i}>
                {para.pre}
                <b>{para.term}</b>
                {para.post}
              </p>
            );
          })}
        </section>
      ))}
    </div>
  );
}
