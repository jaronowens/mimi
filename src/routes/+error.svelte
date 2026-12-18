<script lang="ts">
	import { page } from '$app/state';
</script>

<svelte:head>
	<title>{page.status === 401 ? 'Mimi' : `Error ${page.status}`}</title>
</svelte:head>

<!-- A 401 means the session was lost: the root layout is already redirecting to /login, so show nothing. -->
{#if page.status !== 401}
	<section class="error">
		<h1>{page.status}</h1>
		<p>{page.error?.message}</p>
		<button type="button" onclick={() => location.reload()}>Retry</button>
	</section>
{/if}

<style>
	.error {
		max-width: 40rem;
		margin: 3rem auto;
		text-align: center;
	}
</style>
