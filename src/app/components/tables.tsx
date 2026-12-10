import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { Leaderboard, StandingTable, TeamLeaderboard } from '../../core/model';
import { initials } from '../lib/format';
import { usePrefs } from '../lib/store';
import { Crest, Form, Notice, providerName } from './ui';

export function Standings({ table, compact, highlight = [] }: { table: StandingTable; compact?: boolean; highlight?: string[] }) {
  const prefs = usePrefs();
  const favs = new Set([...prefs.teams.map((t) => t.id), ...highlight]);
  const zones = [...new Set(table.rows.map((r) => r.zone).filter(Boolean))] as string[];
  const zoneColor = (z?: string) => (z ? ['var(--accent)', 'var(--win)', '#6aa8ff', 'var(--warn)', 'var(--loss)'][zones.indexOf(z) % 5] : 'transparent');
  return (
    <div>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>#</th>
              <th className="l">Team</th>
              <th>P</th>
              {!compact && <><th>W</th><th>D</th><th>L</th><th>GF</th><th>GA</th></>}
              <th>GD</th>
              <th>Pts</th>
              {!compact && table.rows.some((r) => r.form) && <th className="l">Form</th>}
            </tr>
          </thead>
          <tbody>
            {table.rows.map((r) => (
              <tr key={r.team.id} className={favs.has(r.team.id) ? 'hl' : ''}>
                <td><span className="zone" style={{ background: zoneColor(r.zone), marginRight: 6 }} />{r.position}</td>
                <td className="l">
                  <Link to={`/team/${r.team.id}`} className="teamcell">
                    <Crest src={r.team.crest} name={r.team.name} code={r.team.code} />
                    <span className="ellipsis">{r.team.name}</span>
                  </Link>
                </td>
                <td>{r.played}</td>
                {!compact && <><td>{r.won}</td><td>{r.drawn}</td><td>{r.lost}</td><td>{r.goalsFor}</td><td>{r.goalsAgainst}</td></>}
                <td>{r.goalDifference > 0 ? '+' : ''}{r.goalDifference}</td>
                <td className="pts">{r.points}</td>
                {!compact && table.rows.some((x) => x.form) && <td className="l"><Form s={r.form} /></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {zones.length > 0 && (
        <div className="row wrap xs muted" style={{ marginTop: 10, gap: 14 }}>
          {zones.map((z) => (<span key={z} className="row" style={{ gap: 6 }}><span className="zone" style={{ background: zoneColor(z), height: 12 }} />{z}</span>))}
        </div>
      )}
      <div className="xs muted" style={{ marginTop: 10 }}>
        {table.computed ? table.note : `Official table from ${providerName(table.source)}.`}
        {!zones.length && ' Qualification and relegation places are shown only when the data provider supplies them.'}
      </div>
    </div>
  );
}

export function PlayerBoard({ board, limit = 10, showMeta = true }: { board: Leaderboard; limit?: number; showMeta?: boolean }) {
  const [all, setAll] = useState(false);
  const rows = all ? board.rows : board.rows.slice(0, limit);
  let lastV = -1, rank = 0;
  return (
    <div>
      {rows.map((r, i) => {
        if (r.value !== lastV) { rank = i + 1; lastV = r.value; }
        const bits = [
          r.appearances != null ? `${r.appearances} apps` : null,
          r.minutes != null ? `${r.minutes} min` : null,
          board.key === 'goals' && r.penalties ? `${r.penalties} pens` : null,
          board.key === 'goals' && r.assists != null ? `${r.assists} ast` : null,
          r.perMatch != null ? `${r.perMatch}/match` : null,
        ].filter(Boolean);
        return (
          <div key={r.playerId + i} className="lb-row">
            <span className="rk">{rank}</span>
            <Link to={`/player/${r.playerId}`} className="row" style={{ minWidth: 0 }}>
              <span className="avatar">{initials(r.player)}</span>
              <span className="grow" style={{ minWidth: 0 }}>
                <div className="ellipsis" style={{ fontWeight: 600 }}>{r.player}</div>
                {showMeta && <div className="meta ellipsis">{[r.team, r.nationality, ...bits].filter(Boolean).join(' · ')}</div>}
              </span>
            </Link>
            <span className="v">{r.value}</span>
          </div>
        );
      })}
      {board.rows.length > limit && (
        <button className="btn sm ghost" style={{ marginTop: 6 }} onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${board.rows.length}`}</button>
      )}
      <div className="xs muted" style={{ marginTop: 8 }}>
        {board.computed ? `Counted by Halfspace from ${providerName(board.source)} match data. ${board.method ?? ''}` : `From ${providerName(board.source)}. ${board.method ?? ''}`}
      </div>
    </div>
  );
}

export function TeamBoard({ board, limit = 8 }: { board: TeamLeaderboard; limit?: number }) {
  return (
    <div>
      {board.rows.slice(0, limit).map((r, i) => (
        <div key={r.team.id} className="lb-row">
          <span className="rk">{i + 1}</span>
          <Link to={`/team/${r.team.id}`} className="row" style={{ minWidth: 0 }}>
            <Crest src={r.team.crest} name={r.team.name} code={r.team.code} size="md" />
            <span className="grow ellipsis" style={{ fontWeight: 600 }}>{r.team.name}{r.display && <div className="meta">{r.display}</div>}</span>
          </Link>
          <span className="v">{r.value}</span>
        </div>
      ))}
      <div className="xs muted" style={{ marginTop: 8 }}>{board.method}</div>
    </div>
  );
}

export function NoData({ what }: { what: string }) {
  return <Notice>{what} is not available for this competition from our current free data sources. We show it as soon as a provider supplies it — we never fill gaps with estimates.</Notice>;
}
