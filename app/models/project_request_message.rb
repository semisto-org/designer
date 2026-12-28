# One message of the team's discussion of a request (ProjectRequest), read
# and written by the people who read the form's requests
# (RequestForm#reader?). Plain text, like a map's discussion, which takes the
# thread over when the request becomes a map (ProjectRequests::MakeMap).
# A message without an author is the notes the team kept before the
# discussion existed, or a message whose author's account was deleted.
class ProjectRequestMessage < ApplicationRecord
  MAX_LENGTH = Comment::MAX_LENGTH

  belongs_to :project_request
  belongs_to :author, class_name: "User", optional: true

  normalizes :body, with: ->(b) { b.to_s.gsub(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/, "").gsub("\r\n", "\n").strip }

  validates :body, presence: true, length: { maximum: MAX_LENGTH }

  scope :chronological, -> { order(:created_at, :id) }

  def as_json_for(user)
    {
      id: id, body: body, createdAt: created_at.iso8601,
      author: author && { id: author.id, name: author.display_name, avatarUrl: author.avatar_url },
      mine: author_id.present? && author_id == user&.id
    }
  end
end
