# What the AI knows

The AI answers from documents and FAQs, under **AI** in the app. Each answer in the inbox
says which of them it was based on.

## Files it reads

Drop one on a new document, look it over, and save.

| File | Becomes |
|---|---|
| PDF | headings, paragraphs and tables, without the page numbers |
| Word, Excel, CSV | the same, tables as tables |
| Text, Markdown, JSON | itself |
| A photo, a scanned PDF | what is written on it, by the model that answers your customers |

All of it happens in your browser. Only a photo or a page without words goes to your AI
provider, which needs a model that can see.

## Pages on the web

Paste a web address on a new document instead: your FAQ, your terms, your documentation. Its
text is read with headings, lists and tables, without the menu around it, and **read again every
hour**. What changed there is what the AI tells from then on.

- One address is one page. Add several for several pages. For documentation, `llms.txt` or
  `llms-full.txt` often has all of it at once.
- When the page is down, or suddenly almost empty, what it said last still stands, and the
  document says why.
- **Read again**, in its menu, does so now. **Write it here instead** keeps the words and lets go of
  the page.
- A page that only appears once a browser has run its scripts has no text to read, and one that asks
  to sign in, or is inside your own network, is not read either.

## Photos and files it sends

A FAQ or a document can have up to five, under **The AI can send**: a poster, a price list, a
size chart. Say what each one is, as that is how the AI picks it. It sends one along when a
customer asks for it, or asks about the very thing it shows, and not twice unless they ask again.

| Where | What goes out |
|---|---|
| WhatsApp | photos, MP4, sound, PDF, Word, Excel, text |
| Instagram | photos, MP4, sound, PDF |
| Facebook | all of WhatsApp's |
| Threads | photos, MP4 |
| Discord | all of WhatsApp's, what is over 10 MB as a link |
| Email | any of them, one attached to each reply |
| TikTok, TikTok Shop | photos |

A file you drop on a document to be read is not sent to anyone, unless you press **Let the AI
send this file**.

## Searching it

A question finds what it means and the words in it: "kekecilan" finds the FAQ about
exchanging sizes, and "KL-02" finds KL-02.

Meaning needs an **embedding model**. It is chosen under AI, Chats,
**Knowledge**, apart from the model that answers: chats can run on Qwen or Claude and the search
on another.

- **Automatic** takes the first that is connected of OpenAI, Gemini, Mistral, Qwen,
  OpenRouter, and your own server.
- **By words** uses none. It works without any provider, and finds less.
- **One of your choice.** Everything is read again after a change; until that is done, the
  old way still finds it.

A short message is looked up with what the customer wrote before it as well, and what the
last answers came from comes along: "what time does it start?" is about the webinar you
were talking about.

**Try a question** shows what the AI would be given, and how sure the search is of it.

## On your own server

Any server with OpenAI's API works, such as [Ollama](https://ollama.com):

```sh
ollama pull bge-m3
```

Then connect **Own server** with its address, such as `http://ollama:11434/v1`. With
nothing else connected that is all: the search uses it, and no document leaves your server.

How often four open models find the right entry, for 70 questions as Indonesian customers
type them, over a made-up shop with 108 entries:

| Model | Size | First | In the first 3 |
|---|---|---|---|
| `bge-m3` | 1.2 GB | 90% | 96% |
| `embeddinggemma` | 620 MB | 89% | 96% |
| `qwen3-embedding:0.6b` | 640 MB | 71% | 83% |
| By words, without a model | | 53% | 70% |

It is a small test, meant to compare. Run it on another model with:

```sh
EMBED_URL=http://127.0.0.1:11434/v1 bun apps/api/evals/search.ts bge-m3
```

## Why there is no vector database

A shop's knowledge is a few thousand passages at most. They are kept in Postgres and
searched in memory, in under 25 ms for 5,000 of them.

Larger systems such as [RAG-Anything](https://github.com/HKUDS/RAG-Anything) build a graph of
everything in the documents. That takes a Python service with gigabytes of models beside
Palaloe, and many questions to a paid model for each document. What they are good at here is
reading any kind of file, and Palaloe does that part itself.
