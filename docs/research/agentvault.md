Agent Vault lets an AI agent check out and sign in on your behalf. Your real card
number and passwords are kept in a vault and typed into the site only at the
moment of a fill. The agent is handed only placeholders, never the real values,
with one narrow read-back exception for
text a site echoes back onto the page.

## Connect your agent

Agent Vault works with the agents you already use. Pick yours to set it up in
about 2 minutes, with no API key to copy.
Using another agent? Any MCP client that supports streamable HTTP and OAuth can
connect.
See Connect your agent.

## How it works

1. You add your card, addresses and logins to the vault from the dashboard.
2. Your agent receives **mock tokens** instead, such as `av_card_1_number_u7x2k`.
   They mean nothing anywhere else.
3. The agent drives a browser that runs inside the Agent Vault **proxy**, and
   fills checkout and sign-in fields with tokens.
4. At each fill, the proxy checks your rules, swaps the token for the real
   value, and types it into the merchant’s page. The merchant gets the real
   value. The agent never does.

The agent sends a token. The proxy types the real value into the page at the last moment.

A stolen token only works inside the proxy, for the account that owns it. A
login fills only on its registered site, your other details only on a site you
authorized, and a card only within its agent card’s limits. A card with no agent card has
no spending caps or merchant rules, only your plan’s payment quota.
How it works follows one checkout step by step, and
the Security model sets out what an attacker gets.

## Who it is for

## Account holders

You want an agent to buy things or sign in for you, and you want to decide
how much it spends, where, and when it asks you first.

## Developers

You are building an agent that pays or signs in, and you want no card
numbers or passwords in its prompts, logs or tool output.

## Safer than giving each agent its own card

A virtual card per agent caps spending, but the agent still holds a working card
number. Anyone who gets that number out of the agent’s context can use it.


|  | Virtual card per agent | Agent Vault |
| --- | --- | --- |
| The agent holds | A working card number | A token that is useless outside the proxy |
| If the context leaks | The number works elsewhere | The token is a meaningless string |
| Limits apply | When the issuer authorizes the charge | Before the number is typed into the page |
| Card charged | A separate card issued for the agent | The card you already have |
| Passwords | Not covered | Covered by the same token model |

## What you control

## Spending limits

Caps per transaction, per day, per week and per rolling 30 days.

## Merchant rules

Block specific sites, or on Enterprise, allow only the sites you name.

## Purchase approval

Above an amount you choose, the checkout waits for your yes.

## Human handoff

Bank checks, one-time codes and CAPTCHAs come to you on the live page.

## Kill switch

Stop every agent in one click.

## Activity log

Sessions, fields filled by kind, and refusals with their reasons, recorded
on a best-effort basis.

An **agent card** holds these rules on top of your own card. It has no card
number of its own. See Agent cards.

## What Agent Vault is not

| It is not | Because |
| --- | --- |
| A payment processor | It moves no money. The merchant and your card issuer hold the financial record |
| A way around bot detection | CAPTCHAs, 3-D Secure and one-time codes are handed to you, never solved |
| An everyday password manager | It stores logins for agents, and most stored values are never shown back to you |
| A way to hide your card from the merchant | The merchant receives your real card. Agent Vault keeps it from the agent |

## Who makes Agent Vault

Agent Vault is a product of SocialConnect Labs, Inc., doing business as Self
Labs, the company behind Self. The company publishes its
Terms of Service and
Privacy Notice on self.xyz. Questions about either,
or about Agent Vault’s own terms, go to team@self.xyz.

## Next steps

## Quickstart

From sign-up to your agent’s first checkout, in about 15 minutes.

## Core concepts

The terms the rest of the docs use.

## Choose an integration

MCP server, Playwright SDK, or the agent skill.

## FAQ

Short answers to the questions new users ask first.

LINKS:
https://docs.agentvault.io/llms.txt
https://docs.agentvault.io/#content-area
https://docs.agentvault.io/
https://app.agentvault.io/dashboard
https://docs.agentvault.io/agents/overview
https://docs.agentvault.io/mcp/setup
https://docs.agentvault.io/security/model
https://docs.agentvault.io/reference/http-api
https://docs.agentvault.io/get-started/quickstart
https://docs.agentvault.io/get-started/concepts
https://docs.agentvault.io/get-started/how-it-works
https://docs.agentvault.io/get-started/choose-an-integration
https://docs.agentvault.io/get-started/faq
https://docs.agentvault.io/guides/first-checkout
https://docs.agentvault.io/guides/quick-checkout
https://docs.agentvault.io/guides/sign-in
https://docs.agentvault.io/guides/agent-signup
https://docs.agentvault.io/guides/challenges
https://docs.agentvault.io/guides/live-cvv
https://docs.agentvault.io/guides/page-hints
https://docs.agentvault.io/guides/confirming-outcomes
https://docs.agentvault.io/dashboard/overview
https://docs.agentvault.io/dashboard/cards
https://docs.agentvault.io/dashboard/wallet
https://docs.agentvault.io/dashboard/agent-cards
https://docs.agentvault.io/dashboard/logins
https://docs.agentvault.io/dashboard/identity-and-addresses
https://docs.agentvault.io/dashboard/destinations
https://docs.agentvault.io/dashboard/api-keys
https://docs.agentvault.io/dashboard/approvals-and-notifications
https://docs.agentvault.io/dashboard/activity
https://docs.agentvault.io/dashboard/billing
https://docs.agentvault.io/dashboard/data-and-deletion
https://docs.agentvault.io/#connect-your-agent
https://docs.agentvault.io/#how-it-works
https://docs.agentvault.io/#who-it-is-for
https://docs.agentvault.io/#safer-than-giving-each-agent-its-own-card
https://docs.agentvault.io/#what-you-control
https://docs.agentvault.io/#what-agent-vault-is-not
https://docs.agentvault.io/#who-makes-agent-vault
https://docs.agentvault.io/#next-steps
https://docs.agentvault.io/security/agent-context#the-guarantee
https://docs.agentvault.io/agents/meta-muse
https://docs.agentvault.io/agents/grok-bot
https://docs.agentvault.io/agents/openclaw
https://docs.agentvault.io/agents/claude-code
https://docs.agentvault.io/agents/hermes
https://docs.agentvault.io/agents/claude-desktop
https://docs.agentvault.io/agents/antigravity
https://docs.agentvault.io/agents/codex
https://self.xyz
https://self.xyz/terms
https://self.xyz/privacy
https://github.com/selfxyz
https://x.com/selfxyz
https://docs.agentvault.io/security/disclosure
https://www.mintlify.com?utm_campaign=poweredBy&utm_medium=referral&utm_source=self-labs