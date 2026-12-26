import en from '../locales/controls.en.json';
import zh from '../locales/controls.zh-CN.json';
import type { Translate } from '../i18n';
function Cell({ text }: { text: string }) {
  return (
    <>
      {text
        .split(/(`[^`]+`)/g)
        .map((part, i) => (part.startsWith('`') ? <code key={i}>{part.slice(1, -1)}</code> : part))}
    </>
  );
}
export function ControlsPage({ language, t }: { language: string; t: Translate }) {
  const tables = language === 'zh-CN' ? zh : en;
  const titles = ['mouseTable', 'dragTable', 'selectionTable', 'lineTable'] as const,
    intros = ['mouseIntro', 'dragIntro', 'selectionIntro', 'lineIntro'] as const;
  return (
    <div className="page controls-page">
      <div className="page-heading">
        <h1>{t('controls')}</h1>
      </div>
      <p className="muted">{t('controlsIntro')}</p>
      {tables.map((table, i) => (
        <section key={titles[i]} className="reference-section">
          <h2>{t(titles[i])}</h2>
          <p className="muted">{t(intros[i])}</p>
          <div className="reference-scroll" tabIndex={0} aria-label={t(titles[i])}>
            <table>
              <thead>
                <tr>
                  {table.headers.map((header) => (
                    <th key={header} scope="col">
                      {header}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((row, j) => (
                  <tr key={j}>
                    {row.map((cell, k) =>
                      k === 0 ? (
                        <th key={k} scope="row">
                          <Cell text={cell} />
                        </th>
                      ) : (
                        <td key={k}>
                          <Cell text={cell} />
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ))}
    </div>
  );
}
