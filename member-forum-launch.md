# Member forum launch checklist

- Review this branch first. No changes to billing, radio playback, signup, public Channels posts, or production settings.
- Production uses the existing `MEMBERS` R2 binding with a separate `member-forum/topic/` prefix. Before enabling, confirm the bucket is not served by r2.dev, public custom domains, or any generic object-serving endpoint. Keep disabled if this check fails.
- Confirm the server authority endpoints return a linked UIDL, Radio scope `owner` for the station owner, and current `active:true` for a paying member. A trial alone does not unlock the forum. Free listening and the trial offer are unchanged.
- Set `FORUM_ENABLED=true` only in the environment approved for the test. It is deliberately not configured in this branch; the API returns unavailable by default.
- From /membership, open /forum. With a member session, submit a suggestion. With an independent member session, add a reply; the second member must not be able to decide. With the station owner's session, record a status and reason. Confirm the first member sees it, and signed-out/nonmember/trial sessions cannot read or write forum records.
- Local command: `node --test member-forum.test.mjs` (Node 24). It uses fake authority and storage. Never test with paid real transactions or secret screenshots.
