"""Original short stories. Each pair of paragraphs makes a page."""

from .models import Story

library = [
    (
        "The Lighthouse Keeper",
        "B1",
        "Рассказ",
        """Every evening, just before sunset, Arthur climbed the narrow stairs to the top of the lighthouse. He counted the steps out of habit. There were exactly eighty, and he had known every one of them for thirty years.

From the small window he could see the village, the green hills and the quiet harbour. On a clear day he could even see a tiny white house on the other side of the bay.

One evening in October, a thick fog rolled in from the sea. Arthur turned on the light and watched its beam disappear into the grey air. Somewhere below, a bell rang twice.

He opened the window. The sound came again. It was too close to be a ship and too far away to be the door. He reached for his coat and took a small lamp from the shelf.

Outside, the wind was cold and the path was wet. Arthur walked slowly towards the shore. Near the rocks he noticed a small wooden boat. There was no one inside, just a red blanket and a little brass bell.

A piece of paper was tied to the bell with blue string. The writing was familiar. “Please look after my boat. I will be back in the morning.” Arthur smiled. He knew exactly where to look.

When he was a boy, his sister Rose had built a boat just like this one. They used to send letters across the bay and wait for the tide to bring them back.

Rose had moved to the city many years ago. Every summer she promised to visit, but there was always another train to catch or another job to finish. Now her boat was here.

At sunrise Arthur put two cups on the kitchen table. Before the water could boil, someone knocked at the door. A woman in a yellow coat stood outside, holding a ball of blue string.

“You still count the steps?” she asked. Arthur laughed and gave her a cup. “Only when I go up,” he said. “On the way down, I have the whole sea to look at.”""",
    ),
    (
        "A Day in London",
        "A2",
        "Путешествия",
        """It was my first day in London. I had a map, a blue umbrella and a list of places to visit. My friend Lucy met me at the station at nine.

“Put the map away,” she said. “Today we are going to take the first bus we see.” A minute later, a red bus stopped in front of us.

We went upstairs and sat by the window. The streets were busy. People were buying flowers, reading newspapers and running to work. A man on a bicycle waved at us.

When the bus crossed the river, I saw the clock tower. We got off and walked along the water. Lucy bought us two hot pies from a small shop near the bridge.

After lunch it started to rain. We opened my umbrella and found a little bookshop. Inside, an old woman was reading a story to some children. We stayed until the end.

On the train home, I looked at my list. I had only seen one place on it. But now I had a new list, full of places I wanted to see again.""",
    ),
    (
        "The Perfect Cup of Coffee",
        "B1",
        "Образ жизни",
        """My grandfather made coffee every morning at seven. He never used a clock. The smell of fresh bread from the bakery across the street was his signal to begin.

First he warmed two cups with hot water. Then he weighed the beans and slowly turned the handle of his old coffee grinder. The sound filled the kitchen.

I wanted to learn his secret, so one morning I brought a notebook. I wrote down the weight of the beans and the temperature of the water. I even counted the seconds.

At home I followed my notes exactly. The coffee was good, but it tasted different. I tried again with another kind of water. Still, something was missing.

On Sunday my grandfather came to visit. We sat by the window and talked about the people in the street. He told me a funny story about the baker.

I took a sip and suddenly the coffee was perfect. My grandfather smiled. “How many cups did you make the first time?” he asked. I closed my notebook.""",
    ),
    (
        "Into the Wild",
        "B2",
        "Природа",
        """The valley was so quiet that we could hear the river long before we saw it. On our map it was a thin blue line, almost lost between the mountains. In front of us it was wide, fast and full of snow from the peaks.

Our guide, June, stopped under a tall pine tree. She studied the opposite bank for a moment, then took off her heavy pack. “We will have to wait,” she said.

I had expected a long walk, but waiting was harder. I kept checking my watch. Upstream, a branch turned slowly in the current. A bird landed on it and rode it like a tiny boat.

June pointed to a dark mark on a rock. The water was already lower than when we arrived. As the afternoon cooled, less snow was melting high above us.

By sunset we could cross safely. Halfway across, I looked back. A family of deer had appeared on the bank where we had spent the afternoon. They were waiting for us to leave.

That night I added a small mark to the map. Beside it I wrote just one word. Wait.""",
    ),
    (
        "A Cat Above Paris",
        "A2",
        "Рассказ",
        """Every night a black cat sits on the roof above my room. He watches the lights of Paris. I call him Max, but he never comes when I call.

One evening I put a plate of fish by the window. Max looked at the fish and then at me. He walked away.

The next day I heard music upstairs. An old man was playing the piano. Max was asleep on a chair by his side.

“Is this your cat?” I asked. The man laughed. “No, this is my audience. He comes for the music.”

Now I play the piano every evening. I am still learning. Sometimes Max stays for a song. Sometimes he goes back to the roof.

Yesterday he stayed for two songs. I think I am getting better.""",
    ),
    (
        "My Yellow Bike",
        "A1",
        "Повседневность",
        """I have a yellow bike. It has a big basket and a little bell. I ride it to the market on Saturday.

My mother has a flower shop. I help her in the morning. I put red flowers in the basket and ride to the park.

There is a small café in the park. The woman at the café buys the flowers. She puts one on every table.

She gives me a cup of tea. I sit in the sun and read a book. My bike is under a tree.""",
    ),
    (
        "A Letter from Space",
        "B2",
        "Наука",
        """Dear Sam, you asked what I miss most about Earth. Before we left, I thought I would miss the sea or the smell of rain. It turns out that I miss putting things down.

Here, if I leave a pencil on the table, it will drift away. Yesterday I found my pen floating behind a bag of apples. I lost it three weeks ago.

There are advantages, of course. I can carry heavy equipment with a single finger. I can sleep on the wall. And every ninety minutes, the sun rises again.

This morning I watched a storm over the ocean. From here the clouds looked like white paint on blue glass. Somewhere below those clouds you were probably walking to school.

When I get home, let us go to the beach. We can sit on the sand and listen to the waves. I will put my shoes beside me.

And when we get up to leave, they will still be there.""",
    ),
]


def stories():
    for index, (title, level, category, body) in enumerate(library):
        parts = body.split("\n\n")
        yield Story(
            title=title,
            level=level,
            category=category,
            cover=index,
            count=len(body.split()),
            pages=["\n\n".join(parts[i : i + 2]) for i in range(0, len(parts), 2)],
        )
