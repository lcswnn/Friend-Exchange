-- The Street chatter jokes. One per line, in plain text. Edit them freely, then run this whole file again.
--
-- Blanks: {trader} and {city} are picked from the lists at the bottom, {shares} is a number from 11 to 90,
-- and {ticker} is the stock, such as $JAKE. Every joke needs {ticker}.
--
-- The joke is always the made-up trader's silly reason, never the real person behind the ticker. Nothing about anyone's
-- looks, life, health, love life, money, job, or background. A trader never has a real name, because a friend might share it.

delete from private.chatter_lines;
delete from private.chatter_words;

insert into private.chatter_lines (way, line)
select 'up', btrim(line) from regexp_split_to_table($jokes$
{trader} in {city} backed {ticker} with {shares} shares after a fortune cookie said to act now.
{trader} in {city} grabbed {shares} shares of {ticker} because the chart looked like a duck.
{trader} in {city} picked up {shares} shares of {ticker} while trying to order a pizza.
{trader} in {city} backed {ticker} with {shares} shares when their cat walked across the keyboard. The cat stands by it.
{trader} in {city} grabbed {shares} shares of {ticker} to win an argument with a neighbor.
{trader} in {city} thought {ticker} was a raffle and took {shares} tickets. They've been told. They're keeping them.
{trader} in {city} asked a magic 8 ball about {ticker}, got "ask again later," and backed it with {shares} shares out of impatience.
{trader} lost a bet in {city} and had to back {ticker} with {shares} shares. They've never been happier.
{trader} in {city} backed {ticker} with {shares} shares by accident and is now telling everyone it was the plan.
A pigeon in {city} landed on a laptop and backed {ticker} with {shares} shares, and {trader} is taking the credit.
A book club in {city} ran out of book to talk about and backed {ticker} with {shares} shares.
{trader} in {city} flipped a coin over {ticker}. It landed on its edge, so they grabbed {shares} shares to be safe.
{trader} in {city} drew on the {ticker} chart with a crayon. The line went up, so they grabbed {shares} shares.
{trader} in {city} misheard a podcast and backed {ticker} with {shares} shares. The podcast was about soup.
A bowling league in {city} put its whole snack budget into {ticker}. That's {shares} shares and no nachos until spring.
{trader} in {city} dreamed about a bull, woke up, and backed {ticker} with {shares} shares before breakfast.
{trader} in {city} backed {ticker} with {shares} shares because the button was green.
{trader} in {city} saw somebody else looking at {ticker} and panicked. They now have {shares} shares and no idea why.
A parrot in {city} won't stop saying {ticker}, so {trader} grabbed {shares} shares to see if it knows something.
{trader} in {city} backed {ticker} with {shares} shares to get a free tote bag. There was no tote bag.
$jokes$, '\n') line where btrim(line) <> '';

insert into private.chatter_lines (way, line)
select 'down', btrim(line) from regexp_split_to_table($jokes$
{trader} in {city} dumped {shares} shares of {ticker} after mistaking it for a crypto coin.
{trader} in {city} dumped {shares} shares of {ticker} because Mercury is in retrograde.
{trader} in {city} dumped {shares} shares of {ticker} to free up space on their phone.
{trader} in {city} leaned on the wrong button at lunch and dumped {shares} shares of {ticker}.
{trader} in {city} dumped {shares} shares of {ticker} because their lucky sock is in the wash.
{trader} in {city} dumped {shares} shares of {ticker} after reading the chart upside down.
{trader} in {city} dumped {shares} shares of {ticker} after a goose gave them a look.
{trader} in {city} heard "sail," thought "sell," and dumped {shares} shares of {ticker}. They were on a boat.
{trader} in {city} came last in fantasy football. The punishment was dumping {shares} shares of {ticker}.
{trader} in {city} dumped {shares} shares of {ticker} because it was the last square on their bingo card.
{trader} in {city} heard a loud noise, panicked, and dumped {shares} shares of {ticker}. It was the toaster.
A toddler in {city} got hold of a phone and dumped {shares} shares of {ticker}. Nap time has been moved up.
{trader} in {city} thought {ticker} was a parking app and dumped {shares} shares when the gate didn't open.
{trader} in {city} will only hold an even number of tickers. {ticker} was the odd one out, all {shares} shares of it.
A trivia team in {city} got the stock market question wrong and dumped {shares} shares of {ticker} in protest.
{trader} in {city} traded {shares} shares of {ticker} for a slightly used kayak.
{trader} in {city} ran out of rows in their spreadsheet and dumped {shares} shares of {ticker}.
{trader} in {city} took a tip from a crossword and dumped {shares} shares of {ticker}. 14 across was "exit."
{trader} in {city} had a staring contest with the {ticker} chart, blinked first, and dumped {shares} shares.
{trader} in {city} sneezed mid-scroll and dumped {shares} shares of {ticker}. Bless them.
$jokes$, '\n') line where btrim(line) <> '';

insert into private.chatter_words (blank, word)
select 'trader', btrim(word) from regexp_split_to_table($words$
a retired dentist
a part-time magician
a professional kazoo player
a competitive dog groomer
a lighthouse keeper
a TV weather forecaster
a substitute gym teacher
a semi-retired pirate
a sleepy night guard
a ferry captain
a beekeeper
a wedding DJ
a mattress salesperson
a ghost tour guide
a crossword champion
a roller rink manager
a birdwatcher
a bagpipe teacher
a mini golf pro
a submarine cook
a yo-yo instructor
a karaoke host
a puppet maker
a cheese judge
a hot air balloon pilot
a backup mascot
a chess hustler
a kite salesperson
a cruise ship bingo caller
an amateur astronaut
$words$, '\n') word where btrim(word) <> '';

insert into private.chatter_words (blank, word)
select 'city', btrim(word) from regexp_split_to_table($words$
Tampa
Toledo
Boise
Reno
Omaha
Fresno
Tulsa
Duluth
Scranton
Peoria
Albuquerque
Buffalo
Spokane
Topeka
Des Moines
Sheboygan
Chattanooga
Kalamazoo
Poughkeepsie
Wichita
Winnipeg
Saskatoon
Schenectady
Walla Walla
Tallahassee
Akron
Dubuque
Yonkers
Fargo
Bakersfield
$words$, '\n') word where btrim(word) <> '';
