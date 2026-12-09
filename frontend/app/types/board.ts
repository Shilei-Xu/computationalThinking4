// Someone who may open a board. Boards and users are n:m.
export interface Member {
  id: string
  name: string
  avatarUrl?: string
}

// A board holds objects; every object belongs to exactly one board.
export interface Board {
  id: string
  name: string
  createdAt: string
  members: Member[]
  // Ids of the members who are in the board right now. Only in the list from GET /boards.
  live?: string[]
}
