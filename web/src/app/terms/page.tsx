"use client";

import Link from "next/link";
import { ContactLine, LegalPage, useOperator } from "@/components/legal-page";

/** The terms of using this Mesh. */
export default function TermsPage() {
  const { name } = useOperator();
  return (
    <LegalPage
      title="Terms"
      intro={
        <>
          These are the rules for using this Mesh, which is run by {name}. By using it, you agree to them and to the{" "}
          <Link href="/privacy" className="text-primary">privacy policy</Link>.
        </>
      }
    >
      <section>
        <h2>Who can use Mesh</h2>
        <p>
          Students sign in with their college email, or with Google using it. Others can register for some events as guests. If you are
          under 18, you need your parent or guardian&apos;s consent. Keep your sign-in to yourself; you are responsible for what happens
          with your account.
        </p>
      </section>

      <section>
        <h2>Mesh and colleges</h2>
        <p>
          Mesh is run by students, not by any college. A college or club appearing on Mesh, even with a verified badge, does not mean the
          college runs or endorses it; the badge only means the people who run this Mesh have checked it is genuine. Approvals your
          college needs, such as faculty sign-off for an event, are between your club and your college.
        </p>
      </section>

      <section>
        <h2>Clubs and events</h2>
        <ul>
          <li>Club leads and core teams are responsible for their club, its page, its events and what they post.</li>
          <li>
            Money for events goes straight to the club (by UPI or through the club&apos;s own payment account). Mesh does not hold it.
            Fees, refunds and prizes are between the club and the people who take part.
          </li>
          <li>
            If you organise, the details people give you when they register are for running that event only. Do not use them for anything
            else, share them, or keep them longer than you need.
          </li>
          <li>Judges, scorers and organisers should mark and score fairly.</li>
        </ul>
      </section>

      <section>
        <h2>What you post</h2>
        <p>
          You keep what you post: text, photos, entries, posters. You let Mesh store and show it to the people it is meant for, and to
          everyone where it is public (club pages, public events, results). Only post what you have the right to share.
        </p>
      </section>

      <section>
        <h2>Don&apos;t</h2>
        <ul>
          <li>harass, threaten or discriminate against anyone</li>
          <li>pretend to be someone else, a club you don&apos;t run, or a college</li>
          <li>post anything illegal, sexual, violent or hateful, or anything that isn&apos;t yours to share</li>
          <li>spam, or make clubs, colleges, events or accounts in bulk</li>
          <li>collect other people&apos;s data from Mesh, or use it outside the event it was given for</li>
          <li>try to break into Mesh or get round its limits</li>
        </ul>
      </section>

      <section>
        <h2>Reports</h2>
        <p>
          Anyone can report an event. The people who run this Mesh act on reports, which can include removing content and signing out or
          suspending accounts that break these terms.
        </p>
      </section>

      <section>
        <h2>Open source</h2>
        <p>
          Mesh is free software under the GNU Affero General Public License v3. You can read, change and run the code under that licence.
          The name &ldquo;Mesh&rdquo; and its logo are not part of the licence.
        </p>
      </section>

      <section>
        <h2>No guarantees</h2>
        <p>
          Mesh is provided as it is. We work to keep it running and your data safe, but we cannot promise it will always be available or
          free of mistakes. As far as the law allows, we are not liable for losses from using it, including events that don&apos;t go to
          plan.
        </p>
      </section>

      <section>
        <h2>Changes and the law</h2>
        <p>
          If these terms change in a way that matters, Mesh will show you the new version and ask you to agree before you carry on. You
          can stop using Mesh and delete your account at any time. These terms are governed by the laws of India.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          Questions or complaints: <ContactLine />.
        </p>
      </section>
    </LegalPage>
  );
}
