# Handling reports

Reports land in the database. Nothing tells you when one arrives, so check every day or two while people are playing. Everything here runs in the Supabase **SQL Editor**.

## See what's open

```sql
select * from private.open_reports;
```

| Column | What it is |
| --- | --- |
| `about` | Who the report is about |
| `what` | What they wrote, as it was when it was reported. For a report about a person, their name and ticker |
| `reason` | `hateful`, `bullying`, `private` (private info), or `other` |
| `trade_id` | The trade the words are on. Empty for a report about a person or news |
| `open_about_them` | How many open reports there are about the same person |
| `news_id` | The news the report is about. `what` shows the headline, what the poster typed, and any reply |

## Do something about it

Take down what someone wrote. The trade stays, and the reports about it close:

```sql
select private.remove_caption(123); -- the trade_id
```

Take down news, along with its votes and reply. Its price move is undone, and the reports about it close:

```sql
select private.remove_news(123); -- the news_id
```

Ban someone. This removes them from every exchange, gives everyone backing them their chips back, and closes the reports about them. They can't log back in to play:

```sql
select private.ban('$JAKE');
```

Nothing wrong with it? Close the report:

```sql
select private.dismiss_report(45); -- the report's id
```

## Undo a ban

```sql
update public.accounts set banned = false where ticker = 'JAKE';
```

They come back with their chips but off the exchange, and can list themselves again from the Exchanges tab.

## Delete someone's account for them

People do this themselves in Settings. Use this if someone asks you because they can't, such as a banned person or someone locked out of their email. It can't be undone, and deleting a banned person also wipes the ban. Make sure the request really came from them.

```sql
select private.erase_account((select id from public.accounts where ticker = 'JAKE'));
```

Don't delete people on Supabase's **Users** page. That wipes their friends' shares in them without paying anyone back.

Deleting an account also deletes the reports about that person.

## What a ban doesn't stop

A banned person can sign up again with another email, and rejoin if they still have the invite link. To shut an old link, give the exchange a new one. Everyone copies the new link from the Exchanges tab:

```sql
update public.exchanges set code = default where name = 'The group chat' returning id, code;
```

If two exchanges share that name, use `where id = '...'` instead, because this changes both.
