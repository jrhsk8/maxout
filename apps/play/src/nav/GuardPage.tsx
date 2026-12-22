/** A page that says why you can't see what you asked for. */

interface GuardCopy {
  kicker: string;
  title: string;
  body: string;
  home: string;
}

export interface GuardPageProps {
  copy: GuardCopy;
  onHome: () => void;
  testId: string;
}

export function GuardPage({ copy, onHome, testId }: GuardPageProps) {
  return (
    <div className="panel guard-page" role="alert" data-testid={testId}>
      <div className="screen-heading">
        <span className="screen-kicker">{copy.kicker}</span>
        <h2 className="screen-title">{copy.title}</h2>
      </div>
      <p className="info-banner">{copy.body}</p>
      <button type="button" className="btn-primary" onClick={onHome}>
        {copy.home}
      </button>
    </div>
  );
}
