# Where the two images are pushed from a developer's computer and pulled by the machine.

resource "aws_ecr_repository" "service" {
  name         = "charge-service"
  force_delete = true # `terraform destroy` removes the images with it

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_ecr_repository" "provider" {
  name         = "fake-provider"
  force_delete = true

  image_scanning_configuration {
    scan_on_push = true
  }
}

# Stored images are paid by the gigabyte: an image replaced by a new push goes after a day.
resource "aws_ecr_lifecycle_policy" "untagged" {
  for_each   = { service = aws_ecr_repository.service.name, provider = aws_ecr_repository.provider.name }
  repository = each.value

  policy = jsonencode({
    rules = [{
      rulePriority = 1
      description  = "remove untagged images"
      selection    = { tagStatus = "untagged", countType = "sinceImagePushed", countUnit = "days", countNumber = 1 }
      action       = { type = "expire" }
    }]
  })
}
