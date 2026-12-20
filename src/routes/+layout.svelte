<script lang="ts">
	import favicon from '#lib/assets/favicon.svg';
	import { goto } from '$app/navigation';
	import { page, navigating } from '$app/state';
	import { createApi, loginPath } from '#lib/api/index.ts';
	import { session, logout } from '#lib/session.svelte.ts';
	import { rankHref } from '#lib/rankPrefs.svelte.ts';
	import type { LayoutProps } from './$types';
	import '../css/styles.css';

	let { data, children }: LayoutProps = $props();

	const onLogin = $derived(page.url.pathname === '/login');

	// A 401 partway through a session (from a load or a button) marks the session signed out; send the user to log in.
	// Startup redirects happen in +layout.ts; this covers the session being lost later. If the 401 came from a
	// navigation's load, wait for that navigation to settle first (it ends on the blank 401 error page, at the URL it was
	// going to): calling goto while it is still in flight leaves a stale, unresponsive page behind.
	$effect(() => {
		if (session.state.status === 'signedOut' && !onLogin && !navigating.to) {
			goto(loginPath(page.url), { replace: true });
		}
	});

	// In multi-user mode this leaves the session signed out and the effect above sends the user to /login (returning
	// here afterwards); in single-user mode logout signs straight back in as default.
	const logOut = () => logout(createApi(fetch));

	// The ranker opens on the pool it last showed (specs/05-tag-ranker)
	const rankingsHref = $derived(
		rankHref(session.state.status === 'signedIn' ? session.state.user.username : 'default')
	);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
</svelte:head>

<header class="app-header">
	<a class="app-name" href="/">Mimi</a>
	<nav class="main-navigation">
		<ul>
			<li><a href="/media">Browse</a></li>
			<li><a href="/">Collections</a></li>
			<li><a href={rankingsHref}>Rankings</a></li>
			<li><a href="/">Apps</a></li>
			<li><a href="/">Settings</a></li>
			<!-- stubs. added the default route to quiet error logs in the console until these have actual pages. -->
		</ul>
	</nav>
	{#if !onLogin && session.state.status === 'signedIn'}
		<span class="user">{session.state.user.displayName}</span>
		{#if session.state.mode === 'multi'}
			<button type="button" onclick={logOut}>Log out</button>
		{/if}
	{/if}
</header>

<main>
	{#if data.startupError}
		<section class="error">
			<h1>{data.startupError.status}</h1>
			<p>{data.startupError.message}</p>
			<button type="button" onclick={() => location.reload()}>Retry</button>
		</section>
	{:else}
		{@render children()}
	{/if}
</main>

<style>
	.app-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.5rem 1rem;
		border-bottom: 1px solid #ddd;
	}

	.main-navigation ul {
		font-family: var(--lato);
		padding-inline-start: 0;
		display: flex;
		justify-content: center;
		flex-wrap: wrap;
		list-style: none;
		gap: 0 12px;
		text-transform: uppercase;
		letter-spacing: 0.6px;
		& li {
			& a {
				color: var(--sea-blue);
				text-decoration: none;
				transition: color 125ms ease-in-out;
				&:hover,
				&:focus-visible {
					color: var(--navy);
				}
			}
		}
	}

	.app-name {
		font-weight: bold;
		text-decoration: none;
		color: inherit;
	}

	main {
		padding: 1rem;
	}

	.error {
		max-width: 40rem;
		margin: 3rem auto;
		text-align: center;
	}
</style>
