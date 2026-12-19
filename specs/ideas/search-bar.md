This is from my exploration notes when I was trying to envision the "browse" screen on the front end:

> ### Customizable "browse" display
> Image grid in the middle of the screen. A search bar on the top of the grid that searches by tags. The search bar fills out with itemized tags with x's to remove them from the search. A discrete "search" button so the query is fully formed before searching the API. (Enter also works). Autocomplete.
>
> Below this, filter/sort options. Sort by rating, reaction, affinity.
> Probably filter by rating, filetype (image, animation, video), file source (local vs. hydrus), 
> **Question**: Do the filters or sort modify the list on the front-end, or does it append filters to the search query? *I think it makes more sense for it to append to the query, since the functionality is already there.*
> **Question 2:** Is anything missing from the filters or the sort?

The "Browse" page is the current `/media` route. Do you think we've got what we need to build a search component that supports the tag search query function of `GET /media`? I would be interested in making it a re-usable component for other places we'll need it in the future. We just added namespace support to `mimi-api`, so it could support those as well.
The filters/sorts are more complicated, and I'm not sure if they should be in this spec or are their own thing. `GET /media` has a ton of query parameters, a lot of which wouldn't really apply to a tag search, but I think it could be useful to have an "Advanced Search" slideout that allowed you to fine-tune your search query for the options that make sense. **Question:** is there anything else from rankings that makes sense to sort or filter by?