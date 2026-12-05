Move a folder here back into ../migrations only AFTER the code that no longer uses that column is live on Vercel.
The live site and local dev share one database, so running it earlier breaks the live site.
