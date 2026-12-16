# CurateAI — Curated Source Directory

Research compiled April 2026. Sources organized by platform and topic for use as CurateAI content feeds.

## Operational Notes (December 2026)

- **Reddit** serves unauthenticated `.rss` at roughly one request per minute, so a Category's subreddits are fetched together in one combined request and paced by Reddit's rate-limit headers. Rate-limit errors are transient: the next Ingest Run retries naturally (there is no retry loop inside a run). Because the request is shared, one failure is listed against **each** subreddit Source of that Category in `errors` and `errorSummary`.
- **YouTube** quota is conserved by reading each channel's uploads playlist rather than the search endpoint. Transient HTTP 429/5xx responses get up to three total attempts (two retries) with backoff (delta-seconds `Retry-After` honored, capped at 30 seconds); network failures are not retried. A `YOUTUBE_API_KEY` must be set.
- A bad **Bluesky** actor handle or search query shows as `BlueSky … error: 400 — <API message> — check this Source's Bluesky actor handle/search query`. Fix it by editing or disabling that Source; a 400 is never converted into an empty successful Source.
- A dead **RSS** URL shows as `Status code 404`, and an empty feed (bot-protected sites such as ESPN, disabled by default) shows as `Empty feed response (status …)`. Correct the URL or disable the Source rather than waiting for a retry.
- Each Ingest Run logs one `[ingest] category=… ingested=… errors=… rate_limited=… not_found=… parse=… other=…` line. Its counts are per Source and sum to `errors.length`; see the README for the Reddit shared-request multi-count.
- No Source row is known to be stale as of this note: the Jeff Passan Bluesky handle and Vulture feed were repaired in `76a82dc`. Re-check a row before claiming it is dead.

---

## Table of Contents

- [YouTube Channels](#youtube-channels)
- [Bluesky Accounts](#bluesky-accounts)
- [RSS/Atom Feeds](#rssatom-feeds)
- [Sites Without RSS (Need Custom Scrapers)](#sites-without-rss-need-custom-scrapers)

---

## YouTube Channels

### AI / Machine Learning

| Channel | Handle | Description |
|---------|--------|-------------|
| 3Blue1Brown | @3blue1brown | Mathematical foundations of ML/AI with exceptional visual explanations |
| Andrej Karpathy | @andrejkarpathy | Former Tesla AI Director, OpenAI founding member. First-principles LLM tutorials |
| Yannic Kilcher | @YannicKilcher | Rigorous ML research paper breakdowns |
| Two Minute Papers | @TwoMinutePapers | Concise summaries of cutting-edge AI research |
| AI Explained | @aiexplained-official | Thorough, measured analysis of major AI developments |
| Machine Learning Street Talk | UCMLtBahI5DMrt0NPvDSoIRQ | Long-form interviews with leading AI researchers |
| DeepLearning.AI | @Deeplearningai | Andrew Ng's channel. ML fundamentals and applied AI |
| Jeremy Howard | @howardjeremyp | Creator of fast.ai. Practical deep learning for coders |
| Matthew Berman | @matthew_berman | LLM reviews, open-source model comparisons, local AI tutorials |
| David Shapiro | @DaveShap | AI agents, autonomous systems, agentic frameworks |
| Robert Miles | @RobertMilesAI | AI safety research explained clearly |
| sentdex | @sentdex | Python for AI and finance, reinforcement learning |
| James Briggs | UCv83tO5cePwHMt5XmGcFb3EFg | Vector databases, RAG pipelines, production AI systems |
| Lex Fridman | @lexfridman | Long-form interviews with top AI researchers |
| HuggingFace | @HuggingFace | Open-source ML platform, transformers, diffusion models |

### Cloud Computing

| Channel | Handle | Description |
|---------|--------|-------------|
| Amazon Web Services | @amazonwebservices | Official. re:Invent talks, service deep-dives |
| Google Cloud Tech | @googlecloudtech | Official. BigQuery, GKE, Vertex AI |
| Microsoft Azure | @MicrosoftAzure | Official. Azure services and enterprise cloud |
| Be A Better Dev | @BeABetterDev | AWS-focused tutorials and architecture |
| Digital Cloud Training | @DigitalCloudTraining | AWS certification prep and architecture |
| Tech Primers | @TechPrimers | System design, cloud architecture, microservices |
| A Cloud Guru | @acloudguru | Multi-cloud certification training |
| freeCodeCamp.org | @freecodecamp | Full-length cloud courses (AWS, Azure, GCP) |
| Stephane Maarek | @StephaneMaarek | AWS and Kafka expert |
| Adrian Cantrill | @adriancantrill | Deep AWS networking, IAM, architecture |
| TechWorld with Nana | @TechWorldwithNana | Cloud infrastructure + DevOps |
| IBM Technology | @IBMTechnology | Cloud concepts, AI, quantum computing explainers |

### Web Development

| Channel | Handle | Description |
|---------|--------|-------------|
| Traversy Media | @TraversyMedia | Full-stack crash courses. JS, React, Node, Python |
| Fireship | @Fireship | Fast-paced "100 seconds" format. Frameworks + news |
| The Net Ninja | @NetNinja | Playlist-based React, Vue, Next.js, Node tutorials |
| Kevin Powell | @KevinPowell | CSS Grid, Flexbox, responsive design, animations |
| Web Dev Simplified | @WebDevSimplified | Clear JS/React/CSS concept explanations |
| ThePrimeagen | @ThePrimeagen | Backend performance, Rust, Go, algorithms |
| Jack Herrington | @jherr | Advanced React patterns, micro-frontends |
| Theo - t3.gg | @t3dotgg | TypeScript, Next.js, tRPC, T3 stack |
| JavaScript Mastery | @javascriptmastery | Project-based full-stack React/Next.js builds |
| Hussein Nasser | @haborihussein | Backend engineering, databases, networking protocols |
| Codevolution | @Codevolution | Comprehensive React, Next.js, TypeScript series |
| Wes Bos | @WesBos | JavaScript, CSS, Node.js, Syntax podcast |
| Dreams of Code | @dreamsofcode | Developer productivity, Rust, Go, terminal tooling |
| Matt Pocock | @mattpocockuk | Advanced TypeScript patterns, type-level programming |

### SRE / DevOps

| Channel | Handle | Description |
|---------|--------|-------------|
| TechWorld with Nana | @TechWorldwithNana | Docker, K8s, Terraform, Ansible, CI/CD bootcamps |
| DevOps Toolkit | @DevOpsToolkit | GitOps, K8s, Crossplane, ArgoCD (Viktor Farcic) |
| KodeKloud | @KodeKloud | K8s, Docker, Terraform with hands-on labs |
| Anton Putra | @AntonPutra | Terraform, EKS, Prometheus, Grafana |
| DevOps Directive | @DevOpsDirective | IaC, K8s, CI/CD pipelines, cloud security |
| That DevOps Guy | @intechWeTrust | Kubernetes deep-dives, service mesh (Marcel Dempers) |
| DevOps Journey | @DevOpsJourney | Career guidance + Docker/K8s/Terraform tutorials |
| Rawkode Academy | @RawkodeAcademy | Cloud-native, K8s, Pulumi, live coding |
| DevOps Shack | @DevOpsShack | CI/CD, containerization, infrastructure automation |
| Docker | @DockerIo | Official. Container best practices, Compose, BuildKit |
| CNCF | @caborana | Official. KubeCon talks, K8s/Prometheus/Envoy |
| Jeff Geerling | @JeffGeerling | Ansible, Raspberry Pi, homelab, automation |
| CoderDave | @CoderDave | Azure DevOps and GitHub Actions |

---

## Bluesky Accounts

### AI / Machine Learning

| Name | Handle | Description |
|------|--------|-------------|
| Simon Willison | `simonwillison.net` | AI researcher, Datasette/LLM tools creator. ~46K followers |
| Yann LeCun | `yann-lecun.bsky.social` | Turing Award laureate, NYU Professor. ~33K |
| Andrej Karpathy | `karpathy.bsky.social` | AI researcher, ex-Tesla AI, OpenAI founding team. ~33K |
| Gary Marcus | `garymarcus.bsky.social` | AI/cognitive science researcher, prominent AI critic. ~30K |
| Jeremy Howard | `howard.fm` | fast.ai founder, former Kaggle president. ~21K |
| Thomas Wolf | `thomwolf.bsky.social` | Hugging Face co-founder. ~13K |
| Miles Brundage | `milesbrundage.bsky.social` | AI policy researcher, AVERI Executive Director. ~12K |
| Eugene Yan | `eugeneyan.com` | Principal Applied Scientist at Amazon. ~11K |
| Sebastian Raschka | `rasbt.bsky.social` | LLM researcher, author "Build a Large Language Model From Scratch". ~10K |
| swyx (Shawn Wang) | `swyx.io` | Latent Space podcast, AI engineering. ~9K |
| Chip Huyen | `chiphuyen.bsky.social` | Author "AI Engineering" and "Designing ML Systems". ~6K |
| Clem Delangue | `clem.hf.co` | Hugging Face CEO. ~3K |
| Philipp Schmid | `philschmid.bsky.social` | Tech Lead for LLMs at Hugging Face. ~3K |
| Hugging Face | `hf.co` | Official HF account. ~16K |
| Jay Alammar | `jayalammar.bsky.social` | Author of illustrated transformer guides. ~2K |

### Cloud Computing

| Name | Handle | Description |
|------|--------|-------------|
| Kelsey Hightower | `kelseyhightower.com` | Former Google Cloud, legendary K8s advocate. ~95K |
| Corey Quinn | `quinnypig.com` | "Last Week in AWS" newsletter, cloud economist. ~23K |
| Forrest Brazeal | `forrestbrazeal.bsky.social` | Ex-Google Cloud, author, cloud cartoonist. ~5K |
| Chris Short | `chrisshort.net` | DevOps'ish newsletter, K8s contributor. ~5K |
| Jeff Barr | `jeffbarr.bsky.social` | VP/Chief Evangelist for AWS. ~3K |
| Alex Ellis | `alexellis.bsky.social` | OpenFaaS creator, serverless/cloud-native. ~3K |
| CNCF | `cncf.bsky.social` | Cloud Native Computing Foundation. ~1K |

### Web Development

| Name | Handle | Description |
|------|--------|-------------|
| Dan Abramov | `danabra.mov` | Former React core team, Redux creator. ~64K |
| Wes Bos | `wesbos.com` | Syntax podcast, JS/CSS/Node courses. ~60K |
| Sarah Drasner | `sarahedo.bsky.social` | Sr Dir Engineering at Google, ex-Vue core. ~59K |
| Kent C. Dodds | `kentcdodds.com` | EpicWeb.dev, React/testing expert. ~44K |
| Theo | `t3.gg` | T3 stack, TypeScript, Next.js. ~42K |
| Tanner Linsley | `tannerlinsley.com` | TanStack creator (React Query, Router). ~40K |
| Jake Archibald | `jakearchibald.com` | Web standards expert at Firefox. ~37K |
| Rich Harris | `rich-harris.dev` | Svelte/SvelteKit creator. ~21K |
| Una Kravets | `una.im` | Google Chrome CSS/WebUI DevRel. ~19K |
| Matt Pocock | `mattpocock.com` | Total TypeScript, TS educator. ~15K |
| Ricky (Rick Hanlon) | `ricky.fm` | React core team at Meta. ~14K |
| Rachel Andrew | `rachelandrew.bsky.social` | Chrome DevRel, CSS Grid expert. ~13K |
| Lee Robinson | `leerob.com` | Cursor (ex-Vercel), Next.js content. ~11K |
| Eric Meyer | `meyerweb.com` | CSS pioneer, web standards. ~10K |
| Bramus Van Damme | `bram.us` | Chrome DevRel (CSS, DevTools), CSSWG member. ~10K |
| Jen Simmons | `jensimmons.bsky.social` | Apple Safari/WebKit evangelist. ~9K |
| shadcn | `shadcn.com` | Creator of shadcn/ui. ~9K |
| Mark Dalgleish | `markdalgleish.com` | CSS Modules co-creator, Remix at Shopify. ~7K |
| Harry Roberts | `csswizardry.com` | Web performance consultant. ~6K |
| Heydon Pickering | `heydonworks.com` | Accessibility expert, Inclusive Components. ~5K |

### SRE / DevOps

| Name | Handle | Description |
|------|--------|-------------|
| Kelsey Hightower | `kelseyhightower.com` | K8s, infrastructure, cloud-native. ~95K |
| Julia Evans | `b0rk.jvns.ca` | Wizard Zines, Linux/networking/debugging. ~66K |
| Corey Quinn | `quinnypig.com` | AWS operations and cost optimization. ~23K |
| Charity Majors | `charity.wtf` | Honeycomb CTO, observability pioneer. ~14K |
| Jaana Dogan | `rakyll.org` | Principal Engineer at Google, systems. ~10K |
| Liz Rice | `lizrice.com` | eBPF/Cilium expert, container security author. ~6K |
| Chris Short | `chrisshort.net` | DevOps'ish newsletter. ~5K |
| Cindy Sridharan | `copyconstruct.bsky.social` | "Distributed Systems Observability" author. ~2K |
| Ivan Velichko | `iximiuz.bsky.social` | Linux/containers/K8s educator. ~1K |

---

## RSS/Atom Feeds

All feed URLs verified working (HTTP 200) as of April 2026.

### Cloud Providers

#### AWS

| Feed | URL |
|------|-----|
| Main Blog | `https://aws.amazon.com/blogs/aws/feed/` |
| What's New | `https://aws.amazon.com/about-aws/whats-new/recent/feed/` |
| Security Blog | `https://aws.amazon.com/blogs/security/feed/` |
| Architecture Blog | `https://aws.amazon.com/blogs/architecture/feed/` |
| DevOps Blog | `https://aws.amazon.com/blogs/devops/feed/` |
| Compute Blog | `https://aws.amazon.com/blogs/compute/feed/` |
| Containers Blog | `https://aws.amazon.com/blogs/containers/feed/` |
| Machine Learning Blog | `https://aws.amazon.com/blogs/machine-learning/feed/` |
| Networking Blog | `https://aws.amazon.com/blogs/networking-and-content-delivery/feed/` |
| Database Blog | `https://aws.amazon.com/blogs/database/feed/` |
| Developer Tools Blog | `https://aws.amazon.com/blogs/developer/feed/` |

#### Google Cloud

| Feed | URL |
|------|-----|
| Cloud Blog | `https://cloudblog.withgoogle.com/rss/` |
| Release Notes | `https://cloud.google.com/feeds/gcp-release-notes.xml` |

#### Microsoft Azure

| Feed | URL |
|------|-----|
| Azure Blog | `https://azure.microsoft.com/en-us/blog/feed/` |
| Azure Updates | `https://azure.microsoft.com/en-us/updates/feed/` |

#### Other Cloud/Platform Providers

| Feed | URL |
|------|-----|
| Cloudflare Blog | `https://blog.cloudflare.com/rss/` |
| Vercel Blog | `https://vercel.com/atom` |
| Fly.io Blog | `https://fly.io/blog/feed.xml` |
| Supabase Blog | `https://supabase.com/blog/rss.xml` |
| DigitalOcean Blog | `https://blog.digitalocean.com/rss/` |
| Linode Blog | `https://www.linode.com/blog/feed/` |
| Heroku Blog | `https://blog.heroku.com/feed` |
| Railway Blog | `https://blog.railway.app/feed` |
| Turso Blog | `https://turso.tech/blog/feed.xml` |
| HashiCorp Blog | `https://www.hashicorp.com/blog/feed.xml` |

### Security

| Feed | URL |
|------|-----|
| Krebs on Security | `https://krebsonsecurity.com/feed/` |
| The Hacker News | `https://feeds.feedburner.com/TheHackersNews` |
| BleepingComputer | `https://www.bleepingcomputer.com/feed/` |
| Dark Reading | `https://www.darkreading.com/rss.xml` |
| Schneier on Security | `https://www.schneier.com/feed/atom/` |
| Threatpost | `https://threatpost.com/feed/` |
| The Record | `https://therecord.media/feed` |
| Troy Hunt | `https://www.troyhunt.com/rss/` |
| Risky Business | `https://risky.biz/feeds/risky-business/` |
| Daniel Miessler | `https://danielmiessler.com/feed/` |
| Google Project Zero | `https://googleprojectzero.blogspot.com/feeds/posts/default` |
| Sophos Naked Security | `https://nakedsecurity.sophos.com/feed/` |
| Cisco Talos | `https://blog.talosintelligence.com/rss/` |
| Mandiant | `https://www.mandiant.com/resources/blog/rss.xml` |
| SentinelOne | `https://www.sentinelone.com/blog/feed/` |
| CrowdStrike | `https://www.crowdstrike.com/blog/feed/` |
| Kaspersky Securelist | `https://securelist.com/feed/` |
| Qualys Blog | `https://blog.qualys.com/feed` |
| Palo Alto Unit 42 | `https://unit42.paloaltonetworks.com/feed/` |
| PortSwigger Research | `https://portswigger.net/research/rss` |
| PortSwigger Daily Swig | `https://portswigger.net/daily-swig/rss` |
| CISA News | `https://www.cisa.gov/news.xml` |
| CISA Advisories | `https://www.cisa.gov/cybersecurity-advisories/all.xml` |
| CVE Feed | `https://cvefeed.io/rssfeed/latest.xml` |

### AI Companies & Research

| Feed | URL |
|------|-----|
| OpenAI Blog | `https://openai.com/blog/rss.xml` |
| Google DeepMind | `https://deepmind.google/blog/rss.xml` |
| Google Research | `https://research.google/blog/rss/` |
| Google Blog (AI section) | `https://blog.google/technology/ai/rss/` |
| Meta Engineering | `https://engineering.fb.com/feed/` |
| Hugging Face Blog | `https://huggingface.co/blog/feed.xml` |
| NVIDIA Blog | `https://blogs.nvidia.com/feed/` |
| NVIDIA Deep Learning | `https://blogs.nvidia.com/blog/category/deep-learning/feed/` |
| Cohere Blog | `https://cohere.com/blog/rss.xml` |
| Microsoft Research | `https://www.microsoft.com/en-us/research/feed/` |
| Databricks Blog | `https://www.databricks.com/feed` |
| MarkTechPost | `https://www.marktechpost.com/feed/` |
| The Gradient | `https://thegradient.pub/rss/` |
| Papers With Code | `https://paperswithcode.com/latest/rss` |
| Machine Learning Mastery | `https://machinelearningmastery.com/feed/` |
| BAIR Blog (Berkeley) | `https://bair.berkeley.edu/blog/feed.xml` |
| Distill.pub | `https://distill.pub/rss.xml` |
| Lilian Weng | `https://lilianweng.github.io/index.xml` |
| Jay Alammar | `https://jalammar.github.io/feed` |
| Chris Olah | `https://colah.github.io/rss.xml` |
| Simon Willison | `https://simonwillison.net/atom/everything/` |

### General Tech News

| Feed | URL |
|------|-----|
| Ars Technica | `https://feeds.arstechnica.com/arstechnica/index` |
| The Verge | `https://www.theverge.com/rss/index.xml` |
| TechCrunch | `https://techcrunch.com/feed/` |
| Wired | `https://www.wired.com/feed/rss` |
| ZDNet | `https://www.zdnet.com/news/rss.xml` |
| Techmeme | `https://www.techmeme.com/feed.xml` |
| Hacker News (Front Page) | `https://hnrss.org/frontpage` |
| Hacker News (Best) | `https://hnrss.org/best` |
| Lobsters | `https://lobste.rs/rss` |
| The New Stack | `https://thenewstack.io/feed/` |
| InfoQ | `https://www.infoq.com/feed/` |
| The Pragmatic Engineer | `https://blog.pragmaticengineer.com/rss/` |
| Martin Fowler | `https://martinfowler.com/feed.atom` |
| CSS-Tricks | `https://css-tricks.com/feed/` |
| Smashing Magazine | `https://smashingmagazine.com/feed/` |
| Netflix Tech Blog | `https://netflixtechblog.com/feed` |
| Spotify Engineering | `https://engineering.atspotify.com/feed/` |

### Developer Tools & Frameworks

#### JavaScript / TypeScript

| Feed | URL |
|------|-----|
| Next.js | `https://nextjs.org/feed.xml` |
| React | `https://react.dev/rss.xml` |
| Svelte | `https://svelte.dev/blog/rss.xml` |
| Vue.js | `https://blog.vuejs.org/feed.rss` |
| Angular | `https://angular.dev/blog/feed.xml` |
| Remix | `https://remix.run/blog/rss.xml` |
| Astro | `https://astro.build/rss.xml` |
| Vite | `https://vite.dev/blog.rss` |
| Bun | `https://bun.sh/rss.xml` |
| Deno | `https://deno.com/blog/rss.xml` |
| Node.js | `https://nodejs.org/en/feed/blog.xml` |
| TypeScript | `https://devblogs.microsoft.com/typescript/feed/` |
| ESLint | `https://eslint.org/feed.xml` |
| Tailwind CSS | `https://tailwindcss.com/feeds/feed.xml` |

#### Backend & Systems Languages

| Feed | URL |
|------|-----|
| Rust | `https://blog.rust-lang.org/feed.xml` |
| Go | `https://go.dev/blog/feed.atom` |
| Python | `https://blog.python.org/feeds/posts/default` |
| .NET | `https://devblogs.microsoft.com/dotnet/feed/` |

#### Platforms & Tools

| Feed | URL |
|------|-----|
| GitHub Blog | `https://github.blog/feed/` |
| GitHub Changelog | `https://github.blog/changelog/feed/` |
| GitHub Engineering | `https://github.blog/engineering/feed/` |
| GitLab | `https://about.gitlab.com/atom.xml` |
| Docker | `https://www.docker.com/blog/feed/` |
| Kubernetes | `https://kubernetes.io/feed.xml` |
| JetBrains | `https://blog.jetbrains.com/feed/` |
| VS Code | `https://code.visualstudio.com/feed.xml` |

#### Web Platform & Browsers

| Feed | URL |
|------|-----|
| web.dev | `https://web.dev/feed.xml` |
| Chrome Developers | `https://developer.chrome.com/blog/feed.xml` |
| WebKit | `https://webkit.org/blog/feed/` |
| V8 | `https://v8.dev/blog.atom` |
| Chromium | `https://blog.chromium.org/feeds/posts/default` |
| Mozilla | `https://blog.mozilla.org/feed/` |
| Mozilla Hacks | `https://hacks.mozilla.org/feed/` |

#### Databases & Services

| Feed | URL |
|------|-----|
| Supabase | `https://supabase.com/blog/rss.xml` |
| PlanetScale | `https://planetscale.com/blog/rss.xml` |
| Prisma | `https://www.prisma.io/blog/rss.xml` |
| Stripe | `https://stripe.com/blog/feed.rss` |
| Grafana | `https://grafana.com/blog/index.xml` |
| Datadog | `https://www.datadoghq.com/blog/index.xml` |

---

## Sites Without RSS (Need Custom Scrapers)

These are notable sources with no RSS/Atom feed. Would need a custom adapter (HTML scraper or API integration).

| Site | URL | Notes |
|------|-----|-------|
| Anthropic | anthropic.com/news | Major AI lab, no feed |
| Meta AI | ai.meta.com/blog | Use `engineering.fb.com/feed/` as partial substitute |
| Mistral AI | mistral.ai/news | No feed |
| Stability AI | stability.ai/blog | No feed |
| Perplexity AI | blog.perplexity.ai | Returns 403 on feed endpoints |
| Netlify | netlify.com/blog | No feed |
| NVD (NIST) | nvd.nist.gov | RSS deprecated; use NVD API v2 |

---

## Feed Count Summary

| Category | Verified Feeds |
|----------|---------------|
| Cloud Providers | 25 |
| Security | 24 |
| AI Companies & Research | 21 |
| General Tech News | 17 |
| Developer Tools & Frameworks | 34 |
| **Total** | **121** |
