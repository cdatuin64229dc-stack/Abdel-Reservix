# Enquiry conversations — 20 November 2026

Customers open My enquiries, type in the reply box beneath their question, and
select Send reply. Refresh conversation loads new store messages without
discarding other unsent drafts. Admins read and answer the same conversation in
Customer enquiries. New messages are appended; previous messages are preserved.

The latest sender determines whether an enquiry awaits an admin response.
Customer follow-ups trigger an in-app alert for store admins. Store replies
trigger an alert for the customer. Existing replies were migrated into the
conversation without sending notifications. Their original reply times were
not recorded, so the interface labels them Previous store reply.

Migration `migrations/20261120155508_enquiry_conversations.sql` is installed and
matches the remote migration history. Apply it after the admin-features migration
for new installations. Both existing enquiries and both previous store replies
were preserved. The pre-change backup is in `.recovery/enquiry-conversations/`.

Messages use RLS and guarded RPCs. Customers can reply only to their own enquiry,
cannot impersonate the store, and cannot edit prior messages. Replies require
1–1000 non-whitespace characters. Customer follow-ups are limited to 30 per hour.
The admin reply API remains compatible, and the old `reply` field contains the
latest store answer. Full history is returned in `messages`.

Validation passed:

- 28 isolated PostgreSQL conversation checks, including privacy, history,
  ownership, role enforcement, notifications, and rate limits.
- 20 browser conversation checks with mocked messages, including customer/admin
  exchanges, failure handling, unsent drafts, escaping, and mobile layout.
- 33 existing admin dashboard checks and 14 existing customer account checks.

Tests did not send live messages or create live accounts.

On 21 November 2026, the admin enquiry list was changed to compact customer rows
with contact details, subject, latest-message preview, and Open chat. Only one
conversation opens at a time; switching chats preserves unsent reply drafts.

Archive support was added on 21 November 2026 with migration
`migrations/20261120163824_enquiry_archive.sql`, matching the installed remote
version. Active conversations are shown by default. Use Conversations → Archived
to find archived chats, or All conversations to search both groups. Archive and
Unarchive are owner-only database operations; neither deletes messages nor sends
a customer notification.

Recent-message timestamps determine conversation order. A customer follow-up
automatically unarchives the chat and moves it back into Active. A store reply
updates activity without changing an existing archive decision. Closed chat
lists refresh every 30 seconds while the dashboard is visible. Open chats have
a Refresh chat button that retains unsent drafts.

Archive validation passed 19 isolated PostgreSQL and 16 mocked browser checks.
The existing 33 dashboard and 20 conversation browser checks also passed. Live
permissions were checked without archiving real customer enquiries.
