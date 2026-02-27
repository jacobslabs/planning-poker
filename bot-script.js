function addBots(count = 15) {
    if (!isHost) {
        console.error("Only the Host can add bots!");
        return;
    }

    const firstNames = ["Alice", "Bob", "Charlie", "Dave", "Eve", "Frank", "Grace", "Heidi", "Ivan"];
    const possibleVotes = ['1', '2', '3', '5', '8', '13', '21'];

    for (let i = 0; i < count; i++) {
        const fakeId = 'bot_' + Math.random().toString(36).substr(2, 5);
        const name = firstNames[i % firstNames.length] + ' (Bot)';
        
        // Give them a 70% chance of having already voted to test both UI states
        const hasVoted = Math.random() > 0.3; 
        const vote = hasVoted ? possibleVotes[Math.floor(Math.random() * possibleVotes.length)] : null;

        // Inject into the Host's master state
        gameState.participants[fakeId] = {
            name: name,
            vote: vote,
            hasVoted: hasVoted
        };
    }

    // Force the UI to update and sync the bots to any real clients connected
    broadcastState(); 
    console.log(`✅ ${count} bots added to the room!`);
}

// Run the function immediately to add 18 bots
addBots(18);