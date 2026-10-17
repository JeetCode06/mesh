"use client";

import Link from "next/link";
import { ContactLine, LegalPage, useOperator } from "@/components/legal-page";

/** The privacy policy, written for students under India's DPDP Act, 2023. */
export default function PrivacyPage() {
  const { name } = useOperator();
  return (
    <LegalPage
      title="Privacy policy"
      intro={
        <>
          Mesh is where students run their clubs. This page says what Mesh keeps about you, why, who sees it, and how you can see it,
          change it or delete it. This Mesh is run by {name}, who decide how your data is used (the &ldquo;data fiduciary&rdquo; under
          India&apos;s Digital Personal Data Protection Act, 2023).
        </>
      }
    >
      <section>
        <h2>What Mesh keeps</h2>
        <ul>
          <li>
            <strong>Your account:</strong> your name, your college email, a scrambled form of your password (or your Google sign-in), and
            your college. Some colleges put your roll number, programme, department and year in your email; Mesh reads them from there.
          </li>
          <li>
            <strong>What you choose to add:</strong> a profile photo, your phone number, your interests.
          </li>
          <li>
            <strong>What you do on Mesh:</strong> clubs you join or follow, events you register for and your answers to their forms,
            tickets and check-ins, payments you tell a club about (the UPI reference, not your bank details), certificates, feedback, poll
            votes, competition entries, matches you play, achievements, and the people you connect with.
          </li>
          <li>
            <strong>What keeps Mesh running safely:</strong> your sign-in sessions, the browsers you allow to send you notifications, and
            server logs (including IP addresses), which are kept for a short time to find faults and stop abuse.
          </li>
        </ul>
      </section>

      <section>
        <h2>Why</h2>
        <p>
          Only to run Mesh for you: to sign you in, put you in your college, let you take part in clubs and events, send you the
          notifications and emails that go with them, keep Mesh secure, and fix problems. Mesh does not sell your data, show you ads, or
          use your data to profile you for anyone else.
        </p>
      </section>

      <section>
        <h2>Who sees what</h2>
        <ul>
          <li>
            <strong>Clubs you register with</strong> see your name, email, roll number, department and your answers, so they can run the
            event. Clubs you join see you on their member list.
          </li>
          <li>
            <strong>People you connect with</strong> see your email, and your phone number only if you choose to share it.
          </li>
          <li>
            <strong>Everyone, even without an account,</strong> can see club pages, public events, competition and tournament results,
            and achievements, with the names of the people who won. Judges see competition entries without the entrants&apos; names.
          </li>
          <li>
            <strong>The people who run this Mesh</strong> can verify colleges and clubs, act on reports and sign accounts out. They do not
            browse your data.
          </li>
          <li>
            <strong>Services Mesh relies on</strong> to work: hosting and file storage, email delivery, Google if you sign in with
            Google, your browser&apos;s notification service if you turn notifications on, and Razorpay if a club takes payments through
            it. They handle your data only to provide that service.
          </li>
        </ul>
      </section>

      <section>
        <h2>How long</h2>
        <p>
          While you have an account. If you delete it, your name, email, phone, photo and form answers are erased and you are signed out
          everywhere. Clubs keep the records they need, such as attendance and payments, with no name on them. Achievements you won stay
          on the results with your name removed.
        </p>
      </section>

      <section>
        <h2>Your rights</h2>
        <ul>
          <li>
            <strong>See your data:</strong> download everything Mesh holds about you from <Link href="/profile" className="text-primary">your profile</Link>{" "}
            (&ldquo;Your data&rdquo;).
          </li>
          <li>
            <strong>Correct it:</strong> change your details on your profile, or write to us.
          </li>
          <li>
            <strong>Delete it:</strong> delete your account from your profile at any time.
          </li>
          <li>
            <strong>Withdraw consent:</strong> deleting your account withdraws it. Turning off notifications or phone sharing withdraws
            those.
          </li>
          <li>
            <strong>Nominate someone</strong> to act for you if you die or cannot act: write to us.
          </li>
          <li>
            <strong>Complain:</strong> write to <ContactLine />. We answer within 30 days. If you are not satisfied, you can go to the Data
            Protection Board of India.
          </li>
        </ul>
      </section>

      <section>
        <h2>If you are under 18</h2>
        <p>
          Mesh is for college students. If you are under 18, you need your parent or guardian&apos;s consent to use it, and Mesh does not
          track you or target you in any way.
        </p>
      </section>

      <section>
        <h2>Keeping it safe</h2>
        <p>
          Files are stored privately and opened through short-lived links, passwords are never stored as written, and every request is
          checked against what you are allowed to see. If something goes wrong with your data, we will tell you and the Data Protection
          Board as the law requires.
        </p>
      </section>

      <section>
        <h2>Changes</h2>
        <p>
          If this policy changes in a way that matters, Mesh will show you the new version and ask you to agree before you carry on.
        </p>
      </section>

      <section>
        <h2>Contact</h2>
        <p>
          For anything about your data, write to <ContactLine />.
        </p>
      </section>
    </LegalPage>
  );
}
