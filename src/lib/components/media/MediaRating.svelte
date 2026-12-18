<script lang="ts">
	import type { Reaction, UserMediaChange, UserMediaValues } from '@mimi/api-types';

	interface Props {
		mediaID: number;
		values: UserMediaValues;
		/** Called with the change to send; the page makes the request and passes back the new values. */
		onchange: (change: UserMediaChange) => void;
		disabled?: boolean;
	}

	let { mediaID, values, onchange, disabled = false }: Props = $props();

	const RATINGS = [0, 1, 2, 3, 4, 5];

	const setRating = (rating: number | null) => onchange({ mediaID, rating });
	// Clicking the active reaction clears it
	const toggleReaction = (reaction: Reaction) =>
		onchange({ mediaID, reaction: values.reaction === reaction ? null : reaction });
</script>

<div class="rating">
	<div class="row" role="group" aria-label="Rating">
		{#each RATINGS as n (n)}
			<button
				type="button"
				aria-pressed={values.rating === n}
				{disabled}
				onclick={() => setRating(n)}
			>
				{n}
			</button>
		{/each}
		<button
			type="button"
			class="clear"
			disabled={disabled || values.rating === null}
			onclick={() => setRating(null)}
		>
			Clear
		</button>
	</div>
	<div class="row" role="group" aria-label="Reaction">
		<button
			type="button"
			aria-pressed={values.reaction === 'like'}
			{disabled}
			onclick={() => toggleReaction('like')}
		>
			Like
		</button>
		<button
			type="button"
			aria-pressed={values.reaction === 'dislike'}
			{disabled}
			onclick={() => toggleReaction('dislike')}
		>
			Dislike
		</button>
	</div>
</div>

<style>
	.rating {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
	}

	button[aria-pressed='true'] {
		font-weight: bold;
		outline: 2px solid currentColor;
	}
</style>
