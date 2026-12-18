<script lang="ts">
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { createApi, ApiError, safeNext } from '#lib/api/index.ts';
	import { login } from '#lib/session.svelte.ts';

	// Routing for /login (sending signed-in users on to `next`) happens in the root +layout.ts.

	let username = $state('');
	let pin = $state('');
	let message = $state<string | null>(null);
	let busy = $state(false);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		busy = true;
		message = null;
		try {
			await login(createApi(fetch), username.trim(), pin);
			await goto(safeNext(page.url.searchParams.get('next')), { replace: true });
		} catch (e) {
			message = e instanceof ApiError ? e.message : 'Something went wrong. Try again.';
			pin = '';
		} finally {
			busy = false;
		}
	}
</script>

<svelte:head>
	<title>Log in</title>
</svelte:head>

<form class="login" onsubmit={submit}>
	<h1>Log in</h1>
	<label>
		Username
		<input name="username" autocomplete="username" required bind:value={username} />
	</label>
	<label>
		PIN
		<input
			name="pin"
			type="password"
			inputmode="numeric"
			autocomplete="current-password"
			pattern="[0-9]{'{'}4,8{'}'}"
			title="4 to 8 digits"
			required
			bind:value={pin}
		/>
	</label>
	{#if message}
		<p class="message" role="alert">{message}</p>
	{/if}
	<button type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
</form>

<style>
	.login {
		display: grid;
		gap: 1rem;
		max-width: 20rem;
		margin: 3rem auto;
	}

	label {
		display: grid;
		gap: 0.25rem;
	}

	.message {
		margin: 0;
		color: #b00020;
	}
</style>
