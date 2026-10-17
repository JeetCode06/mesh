# Who can do what

Mesh has no admin accounts. What someone can do comes from their role in
each club, plus a short list of instance operators set in configuration.
Roles are per club: the same person can lead one club and be a member of
another.

The web app shows each person only what they can use (see
`web/src/lib/auth/access-context.tsx`). The API checks every action itself,
club by club, so hiding a page is never what protects it.

## The four levels

| Level | Who | In the menu |
|---|---|---|
| **Member** | Every signed-in student | Events, Calendar, Tickets, Clubs, People, Profile, Inbox, Points |
| **Organiser** | Lead or core team of at least one club | Everything above, plus **Manage** and **Library** |
| **Operator** | Emails in `MESH_OPERATORS` | Everything above, plus **Operators** |

Volunteers and paperwork assignees are members whose event pages also show
the job they've been given. They don't get the organiser menus.

## Members

Anyone signed in can:

- find events and clubs, follow clubs, see the shared calendar
- register for events (members-only events: members of the host or a
  co-hosting club), pay, cancel, and keep their tickets
- answer polls and give feedback at events they attended
- connect with people (a connection shares email, and phone if allowed)
- apply in recruitment rounds
- claim back money they spent for a club they belong to
- record activity points and download their points report
- report an event to the operators
- start a club, which makes them its lead
- download everything Mesh holds about them, and delete their account
  (Profile, "Your data"). Deleting erases their details and ends every
  sign-in; clubs keep attendance and payment records with no name on them.
  An only lead hands the club over first, and upcoming tickets are
  cancelled first.

## Club roles

Within one club, each role can do everything the roles below it can.

| | Member | Volunteer | Core | Lead |
|---|:-:|:-:|:-:|:-:|
| See the roster, file expense claims | ✓ | ✓ | ✓ | ✓ |
| Check people in at the club's events | | ✓ | ✓ | ✓ |
| Keep score in the club's sports tournaments, live | | ✓ | ✓ | ✓ |
| Create, edit and publish events; run the event console (registrants, polls, certificates, paperwork, volunteers, budget) | | | ✓ | ✓ |
| Post announcements, run recruitment, manage paperwork kits | | | ✓ | ✓ |
| Share to and use the template library; invite co-hosts (from any college) | | | ✓ | ✓ |
| Start a fest, invite partner clubs, accept a fest invitation, add events to a fest | | | ✓ | ✓ |
| Choose who can come: own college, chosen colleges, or every college | | | ✓ | ✓ |
| Run an event as a competition: criteria, deadline, judges, ranking, publishing winners | | | ✓ | ✓ |
| Run an event as a sports tournament: knockout or league, the draw, match times and places, declaring winners | | | ✓ | ✓ |
| Build the club's page from blocks; add achievements, put members' competition wins on the page | | | ✓ | ✓ |
| Change roles and positions; club settings and modules | | | | ✓ |
| The club's UPI ID, API keys and webhooks | | | | ✓ |
| Money: ledger, confirm payments, decide claims, refunds | | | treasurer | ✓ |

**Treasurers** are core team members a lead has given the money permission.

**Co-hosting:** when a club accepts a co-host invitation, its leads and core
team organise that event as if it were their own. Its volunteers can check
people in. Its members count as members for members-only events, and its
college's students can register even if the event is only for the host's
college. Money stays with the host club.

**Who can come:** each event is open to its own college (the default),
chosen colleges too, or every college on Mesh. Students only see, and can
only register for, events open to them.

**Competitions:** anyone registered for a competition can send an entry
(one per team for team events, which any teammate can change) until entries
close. Winners get an achievement and hear about it in their inbox.

**Club pages and achievements:** anyone can see a club's page, even
signed out. A win at a competition on Mesh belongs to the winners and shows
on their profiles; the winners' club can put it on its page, and can add a
description and proof but not change the award. Wins from elsewhere are
added by hand and can only name the club's members.

**Judges** don't need a Mesh account. Organisers invite them by email, and
each gets a private link that shows the entries, without the entrants' names,
and a marking sheet for that one event. Removing a judge ends their link and
deletes their marks. Marks are final once results are published.

**Paperwork assignees** can move their own item along (status, notes, signed
copy) and print its letter, whatever their role.

## Operators

The people running a deployment, listed by email in `MESH_OPERATORS`. Mesh
deliberately keeps their powers narrow: they don't run clubs or see
private club data. They can:

- verify clubs (the badge on a club page); the Operators page lists new
  clubs with who started them
- act on reports about events
- sign a user out everywhere (revoke their sessions)
- change system settings (maintenance mode, minimum app version)
