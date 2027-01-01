import React, { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buildings, game, planCitizen } from "../logic/game";
import { currentMonthIndex } from "../logic/edicts";
import { hasCircumstance } from "../logic/rules";
import { electionDate, electionDecisionRequired, electionVote, riggedVotes, type ElectionResponse } from "../logic/elections";
import GameScene from "../scene/GameScene";
import "./election-panel.css";

const ElectionPanel: React.FC = () => {
  const state = useSyncExternalStore(game.subscribe, game.getSnapshot);
  const [collapsedElection, setCollapsedElection] = useState<number | null>(null);
  const letter = useRef<HTMLDialogElement>(null);
  const election = state.election;
  const required = electionDecisionRequired(election);
  const letterOpen = !!election && !state.gameOver && (required || collapsedElection !== election.votingAt);
  useEffect(() => {
    const dialog = letter.current;
    if (!letterOpen || !dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, [letterOpen, election?.phase, election?.votingAt, election?.conduct]);
  if (!election || state.gameOver) return null;
  if (!letterOpen) return (
    <button type="button" className="election-campaign-toggle" aria-label="Open election campaign" aria-expanded={false}
      onClick={() => setCollapsedElection(null)}>Election campaign · {electionDate(election.votingAt)}</button>
  );
  const months = election.votingAt - currentMonthIndex(state);
  const vote = electionVote(state, election.conduct ?? "fair");
  const opponentId = election.opponentId;
  const work = opponentId === null ? null : planCitizen(state, opponentId).work;
  const respond = (response: ElectionResponse) => {
    const error = game.respondElection(response);
    if (error) game.notify(error);
    else setCollapsedElection(game.getSnapshot().election?.votingAt ?? null);
  };
  const title = election.phase === "petition" ? "Election petition" : required ? "Ballot decision" : "Election campaign";

  return (
    <dialog ref={letter} className="election-panel election-letter" aria-labelledby="election-letter-title"
      aria-describedby="election-letter-message" onCancel={(event) => {
        event.preventDefault();
        if (!required) setCollapsedElection(election.votingAt);
      }}>
      <div className="election-letter__seal" aria-hidden="true">
        <svg viewBox="0 0 100 80">
          <circle cx="50" cy="40" r="32" />
          <circle cx="50" cy="40" r="28" />
          <path d="M43 63h19M52 60l-5-29M47 31c-9-12-17-11-23-3 9-3 16-2 23 3Zm0 0c-2-16 6-21 15-17-9 3-12 9-15 17Zm0 0c12-10 20-6 24 4-10-6-16-7-24-4Zm0 0c-12-1-17 6-16 15 4-8 9-12 16-15Z" />
        </svg>
        <span>REPUBLICA DE PALMARICO</span>
      </div>
      <header className="election-letter__date">
        <time dateTime={`${state.year}-${String(state.month).padStart(2, "0")}`}>
          {new Date(state.year, state.month - 1, 1).toLocaleDateString("en", { month: "long", year: "numeric" })}
        </time>
      </header>
      <h2 id="election-letter-title" className="election-letter__title">{title}</h2>
      <div className="election-letter__body">
        <p>Presidente,</p>
        {election.phase === "petition" ? <>
          <p id="election-letter-message">The citizens have petitioned for an election. If you agree, a twelve-month campaign will begin, with polling scheduled for {electionDate(election.votingAt)}.</p>
          <p>{state.electionRefusals ? `You have refused them ${state.electionRefusals === 1 ? "once" : state.electionRefusals === 2 ? "twice" : `${state.electionRefusals} times`} already. Refuse again and they will strike and take up arms.` : "Refuse, and liberty, their respect for you and our relations with the United States will suffer until they get a vote."}</p>
          <p>The island is paused while we await your decision.</p>
        </> : <>
          <p id="election-letter-message">{required
            ? "Polling day is only one month away. We need your instructions on how the votes should be counted."
            : `Your election campaign is underway. Polling is scheduled for ${electionDate(election.votingAt)}, with ${months} ${months === 1 ? "month" : "months"} remaining.`}</p>
          <p role="meter" aria-label="Estimated vote for El Presidente" aria-valuemin={0} aria-valuemax={100} aria-valuenow={vote}>
            Our latest estimate gives you <strong>{vote}%</strong> of the vote. Approval, faction respect and personal edicts can still change the result.
          </p>
          {opponentId === null ? <p>No eligible citizen is available to lead the opposition.</p> : (
            <p>Opposition candidate: {state.citizenProfiles[opponentId].name}, Citizen #{opponentId}.
              {" "}{work === null ? "Currently unemployed." : `Employed at the ${buildings.find((entry) => entry.id === state.placed[work].type)!.name}.`}
              {!required && <>{" "}<button type="button" className="election-letter__link" onClick={() => {
                setCollapsedElection(election.votingAt);
                game.inspectCitizen(opponentId);
                GameScene.instance.locateCitizen(opponentId);
              }}>Inspect opponent</button></>}
            </p>
          )}
          {election.intimidated && <p>Voter intimidation is helping your forecast, but has damaged respect and liberty.</p>}
          {required ? <>
            {hasCircumstance(state, "watchedBallots") ? <p>Foreign observers will count every vote.</p> : <p>Rigging can add at most {riggedVotes(state)} percentage points. It cannot overcome overwhelming opposition, and it will harm liberty, intellectual respect and U.S. relations.</p>}
            <p>The island is paused until you decide.</p>
          </> : <p>{election.conduct === null
            ? "We will ask for your instructions on a fair or rigged ballot one month before polling day."
            : `The ballot will be ${election.conduct === "fair" ? "fair" : "rigged"}. Voting takes place next month.`}</p>}
        </>}
        <p className="election-letter__signature">Your electoral adviser</p>
      </div>
      <footer className="election-letter__actions">
        {required ? election.phase === "petition" ? <>
          <button type="button" onClick={() => respond("hold")}>Hold election</button>
          <button type="button" onClick={() => respond("refuse")}>Refuse election</button>
        </> : <>
          <button type="button" onClick={() => respond("fair")}>Hold fair election</button>
          {!hasCircumstance(state, "watchedBallots") && <button type="button" onClick={() => respond("rig")}>Rig election</button>}
        </> : <button type="button" onClick={() => setCollapsedElection(election.votingAt)}>
          <span aria-hidden="true">&lt;&lt;</span> Continue <span aria-hidden="true">&gt;&gt;</span>
        </button>}
      </footer>
    </dialog>
  );
};

export default ElectionPanel;
