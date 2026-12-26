import { useEffect, useState } from 'react';

/**
 * When Omni is not sure what a sentence meant (NAHM clarify), the three likeliest readings show
 * here: tap one, say "the second one", or say it another way. After three misses in a row Omni
 * stops guessing and asks for short, simple English phrases instead, each shown with how it
 * sounds (a say-it-like spelling): speech recognisers hear short common words best.
 */
export function Suggest({ executor }) {
  const [s, setS] = useState(null);
  const [simple, setSimple] = useState(null);
  useEffect(() => {
    const onSuggest = (e) => {
      setS(e.detail);
      if (e.detail) setSimple(null);
    };
    const onSimple = (e) => setSimple(e.detail || {});
    window.addEventListener('omni:suggest', onSuggest);
    window.addEventListener('omni:simple', onSimple);
    return () => {
      window.removeEventListener('omni:suggest', onSuggest);
      window.removeEventListener('omni:simple', onSimple);
    };
  }, []);

  const runPhrase = (say) => {
    setSimple(null);
    executor.runText(say, 'keyboard');
  };

  return (
    <>
      {s && s.options?.length > 0 && (
        <div className="suggest holo-in" role="dialog" aria-label="Did you mean" data-testid="suggest" data-attempt={s.attempt}>
          <div className="suggest-head">
            <span className="small muted">
              Did you mean… <span data-testid="suggest-try">try {s.attempt} of {s.max}</span>
            </span>
            <button className="tool" aria-label="Close suggestions" data-testid="suggest-close" onClick={() => setS(null)}>✕</button>
          </div>
          <div className="suggest-list">
            {s.options.map((o, i) => (
              <button key={o.intent} className="suggest-chip" data-testid={`suggest-${i + 1}`} data-intent={o.intent} title={o.run ? '' : `Needs details, e.g. "${o.example}"`} onClick={() => executor.pickSuggestion(i)}>
                <b>{i + 1}</b> {o.label}
              </button>
            ))}
          </div>
          <p className="small muted">Tap one, say “the first one”, or say it another way.</p>
        </div>
      )}
      {simple && (
        <div className="suggest simple holo-in" role="dialog" aria-label="Try simple phrases" data-testid="simple-phrases">
          <div className="suggest-head">
            <strong className="small">Let's keep it simple</strong>
            <button className="tool" aria-label="Close" data-testid="simple-close" onClick={() => setSimple(null)}>✕</button>
          </div>
          <p className="small">
            I didn't get “{simple.text}”. Please use short, simple English phrases, one action at a time, and speak a little slowly. Tap one or say it like this:
          </p>
          <div className="suggest-list">
            {(simple.phrases || []).map((p, i) => (
              <button key={p.say} className="suggest-chip" data-testid={`simple-${i + 1}`} onClick={() => runPhrase(p.say)}>
                <span>“{p.say}”</span>
                {p.sounds && <span className="sounds small muted">{p.sounds}</span>}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
